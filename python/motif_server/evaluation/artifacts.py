"""Compare two stored artifacts by loading bytes and running visual metrics.

PNG artifacts decode to RGBA. SVG artifacts rasterize through ``motif-svg`` when
available; otherwise a deterministic placeholder is used only when
``MOTIF_SVG_RASTER`` is unset, and that gap is reported on the return value.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from motif_server.contracts.models import (
    ArtifactComparisonRequest,
    ComparisonAlignment,
)
from motif_server.evaluation.errors import EvaluationError
from motif_server.evaluation.visual import compare_rasters
from motif_server.persistence.artifacts import read_object_bytes
from motif_server.persistence.errors import HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex
from motif_server.persistence.layout import resolve_project_root

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_SVG_PLACEHOLDER_GAP = "svg_raster_placeholder"


def compare_stored_artifacts(
    project_root: Path | str,
    request: ArtifactComparisonRequest,
) -> dict[str, Any]:
    """Load two stored artifacts, align, compare, and return VisualComparison fields.

    Adds ``boardArtifactId: null`` when no comparison board is rendered. SVG
    placeholder gaps are listed under ``gaps`` when present.
    """
    root = resolve_project_root(project_root)
    left_id = request.leftArtifactId.strip()
    right_id = request.rightArtifactId.strip()
    if not is_sha256_hex(left_id) or not is_sha256_hex(right_id):
        raise EvaluationError(
            "leftArtifactId and rightArtifactId must be 64 lowercase hex sha256 digests",
            "invalid_comparison",
        )

    left_bytes = _load_bytes(root, left_id, name="left")
    right_bytes = _load_bytes(root, right_id, name="right")

    gaps: list[str] = []
    left_rgba, left_renderer, left_gaps = _bytes_to_rgba(
        left_bytes,
        resolution=request.resolution,
    )
    right_rgba, right_renderer, right_gaps = _bytes_to_rgba(
        right_bytes,
        resolution=request.resolution,
    )
    gaps.extend(left_gaps)
    gaps.extend(right_gaps)

    left_aligned = _align_and_resize(
        left_rgba,
        alignment=request.alignment,
        resolution=request.resolution,
    )
    right_aligned = _align_and_resize(
        right_rgba,
        alignment=request.alignment,
        resolution=request.resolution,
    )

    renderer = _pick_renderer(left_renderer, right_renderer)
    # explicit alignment is treated as canvas for this slice.
    alignment_label: str = (
        "canvas" if request.alignment == "explicit" else request.alignment
    )

    comparison = compare_rasters(
        left_aligned,
        right_aligned,
        purpose=request.purpose,
        alignment=alignment_label,
        background=request.background,
        renderer=renderer,
    )

    payload = comparison.model_dump(mode="json")
    payload["boardArtifactId"] = None
    if gaps:
        # Preserve order while dropping duplicates.
        seen: set[str] = set()
        unique: list[str] = []
        for gap in gaps:
            if gap not in seen:
                seen.add(gap)
                unique.append(gap)
        payload["gaps"] = unique
    return payload


def _load_bytes(root: Path, digest: str, *, name: str) -> bytes:
    try:
        data = read_object_bytes(root, digest)
    except HashMismatchError as exc:
        raise PersistenceError(exc.message, exc.code) from exc
    if data is None:
        raise PersistenceError(f"{name} artifact was not found", "not_found")
    return data


def _bytes_to_rgba(
    data: bytes,
    *,
    resolution: int,
) -> tuple[np.ndarray, str, list[str]]:
    media = _media_type(data)
    if media == "image/png":
        return _decode_png_rgba(data), "stored-png", []
    if media == "image/svg+xml":
        return _rasterize_svg(data, resolution=resolution)
    raise EvaluationError(
        f"unsupported artifact media type {media!r}; expected image/png or image/svg+xml",
        "invalid_comparison",
    )


def _media_type(data: bytes) -> str:
    if data.startswith(_PNG_SIGNATURE):
        return "image/png"
    stripped = data.lstrip()
    if stripped.startswith(b"<svg") or stripped.startswith(b"<?xml"):
        return "image/svg+xml"
    return "application/octet-stream"


def _decode_png_rgba(data: bytes) -> np.ndarray:
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise EvaluationError("PNG bytes could not be decoded", "invalid_comparison")
    if decoded.ndim == 2:
        rgb = cv2.cvtColor(decoded, cv2.COLOR_GRAY2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 3:
        rgb = cv2.cvtColor(decoded, cv2.COLOR_BGR2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 4:
        return cv2.cvtColor(decoded, cv2.COLOR_BGRA2RGBA)
    raise EvaluationError(
        f"unsupported PNG shape {decoded.shape}",
        "invalid_comparison",
    )


def _rasterize_svg(
    svg_bytes: bytes,
    *,
    resolution: int,
) -> tuple[np.ndarray, str, list[str]]:
    binary = _resolve_motif_svg()
    if binary is not None:
        try:
            png_bytes = _motif_svg_render(binary, svg_bytes, resolution=resolution)
            return _decode_png_rgba(png_bytes), "motif-svg", []
        except EvaluationError:
            # Fall through to placeholder policy when binary fails.
            pass

    if _svg_raster_required():
        raise EvaluationError(
            "SVG rasterization required (MOTIF_SVG_RASTER set) but motif-svg is unavailable",
            "svg_raster_unavailable",
        )

    # Deterministic placeholder only when MOTIF_SVG_RASTER is unset.
    placeholder = np.zeros((resolution, resolution, 4), dtype=np.uint8)
    # Opaque centered square so silhouette metrics stay defined and stable.
    inset = max(1, resolution // 4)
    placeholder[inset : resolution - inset, inset : resolution - inset, :] = (
        0,
        0,
        0,
        255,
    )
    return placeholder, "svg-placeholder", [_SVG_PLACEHOLDER_GAP]


def _svg_raster_required() -> bool:
    raw = os.environ.get("MOTIF_SVG_RASTER", "").strip().lower()
    return raw not in {"", "0", "false", "no", "off"}


def _resolve_motif_svg() -> str | None:
    env_path = os.environ.get("MOTIF_SVG", "").strip()
    if env_path != "":
        candidate = Path(env_path)
        if candidate.is_file():
            return str(candidate)
    which = shutil.which("motif-svg")
    if which:
        return which
    return None


def _motif_svg_render(binary: str, svg_bytes: bytes, *, resolution: int) -> bytes:
    width = max(1, int(resolution))
    height = width
    with tempfile.TemporaryDirectory(prefix="motif-svg-compare-") as tmp:
        tmp_path = Path(tmp)
        svg_path = tmp_path / "input.svg"
        png_path = tmp_path / "output.png"
        svg_path.write_bytes(svg_bytes)
        try:
            completed = subprocess.run(
                [
                    binary,
                    "render",
                    str(svg_path),
                    "--width",
                    str(width),
                    "--height",
                    str(height),
                    "--output",
                    str(png_path),
                ],
                capture_output=True,
                timeout=60.0,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise EvaluationError(
                f"motif-svg failed to start: {exc}",
                "svg_raster_unavailable",
            ) from exc
        if completed.returncode != 0 or not png_path.is_file():
            stderr = completed.stderr.decode("utf-8", errors="replace").strip()
            message = stderr if stderr else "motif-svg render failed"
            raise EvaluationError(message, "svg_raster_unavailable")
        return png_path.read_bytes()


def _align_and_resize(
    rgba: np.ndarray,
    *,
    alignment: ComparisonAlignment,
    resolution: int,
) -> np.ndarray:
    working = rgba
    if alignment == "ink-bounds":
        working = _crop_ink_bounds(working)
    # canvas and explicit keep the full (possibly cropped) image, then resize.
    size = max(1, int(resolution))
    if working.shape[0] == size and working.shape[1] == size:
        return working
    resized = cv2.resize(working, (size, size), interpolation=cv2.INTER_AREA)
    if resized.dtype != np.uint8:
        resized = np.clip(resized, 0, 255).astype(np.uint8)
    return resized


def _crop_ink_bounds(rgba: np.ndarray) -> np.ndarray:
    mask = rgba[..., 3] > 0
    if not mask.any():
        return rgba
    rows = np.any(mask, axis=1)
    cols = np.any(mask, axis=0)
    y_idx = np.where(rows)[0]
    x_idx = np.where(cols)[0]
    y0, y1 = int(y_idx[0]), int(y_idx[-1])
    x0, x1 = int(x_idx[0]), int(x_idx[-1])
    return rgba[y0 : y1 + 1, x0 : x1 + 1]


def _pick_renderer(left: str, right: str) -> str:
    if left == right:
        return left
    if "motif-svg" in (left, right):
        return "motif-svg"
    if "svg-placeholder" in (left, right):
        return "svg-placeholder"
    return f"{left}+{right}"
