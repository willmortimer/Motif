"""Observation generation route.

Renders through the typed Node ``design.render`` helper (``design_render``),
always measures the artwork PNG, publishes a kind-specific PNG, and returns
``ObservationResult`` fields with optical measurements.

With ``MOTIF_OBSERVE_STUB=1``, publishes an 8x8 PNG for artwork / actual-size
tests. Unavailable kinds still return ``observation_unavailable``.
"""

from __future__ import annotations

import os
from typing import Any, Literal

import cv2
import numpy as np
from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.contracts.models import ObservationKind, ObservationResult
from motif_server.imaging import prepare_image, segment_prepared
from motif_server.optical.design_render import design_render
from motif_server.optical.measure import measure_optical
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root

_STUB_SIZE = 8
_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_STUB_REVISION = "0" * 64
_UNAVAILABLE_KINDS = frozenset({"boundary-difference", "evaluation-board"})
_STUB_KINDS = frozenset({"artwork", "actual-size"})
_CONTOUR_BG = 245
_CONTOUR_STROKE = 20


class ObservationGenerateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    schemaVersion: Literal[1] = 1
    selector: str = Field(min_length=1)
    kind: ObservationKind
    width: int = Field(gt=0)


def build_observations_router() -> APIRouter:
    router = APIRouter(tags=["observations"])

    @router.post("/api/v1/observations/generate")
    def generate(body: ObservationGenerateBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        root = resolve_project_root(body.projectRoot)
        selector = _require_explicit_selector(body.selector)

        if body.kind in _UNAVAILABLE_KINDS:
            raise PersistenceError(
                f"{body.kind} observation is unavailable",
                "observation_unavailable",
            )

        if _observe_stub_enabled():
            if body.kind not in _STUB_KINDS:
                raise PersistenceError(
                    f"{body.kind} observation is unavailable",
                    "observation_unavailable",
                )
            return _stub_observation(
                root,
                selector=selector,
                kind=body.kind,
                width=body.width,
            )

        return _generate_observation(
            root,
            selector=selector,
            kind=body.kind,
            width=body.width,
            project_id=root.name or "project",
        )

    return router


def _require_explicit_selector(selector: str) -> str:
    text = selector.strip()
    if text == "":
        raise PersistenceError("selector is required", "invalid_request")
    if "/" not in text:
        raise PersistenceError(
            "selector must be design/variant",
            "invalid_request",
        )
    return text


def _generate_observation(
    project_root: Any,
    *,
    selector: str,
    kind: ObservationKind,
    width: int,
    project_id: str,
) -> dict[str, Any]:
    canvas = int(width)
    if canvas < 1:
        raise PersistenceError("width must be a positive integer", "invalid_request")

    # Always render the artwork first; optical measurements use this raster.
    rendered = design_render(
        project_root,
        selector=selector,
        parameter="width",
        value=canvas,
        project_id=project_id,
        raster_fit="aspect" if kind == "actual-size" else None,
    )
    artwork_png = rendered.png_bytes
    revision_hash = rendered.revision_hash

    if kind == "artwork":
        return _publish_measured_result(
            project_root,
            selector=selector,
            kind=kind,
            width=canvas,
            revision_hash=revision_hash,
            artwork_png=artwork_png,
            result_png=artwork_png,
        )

    if kind == "actual-size":
        out_w, out_h = _assert_actual_size_dimensions(
            artwork_png,
            canvas,
            expected_width=rendered.png_width,
            expected_height=rendered.png_height,
        )
        return _publish_measured_result(
            project_root,
            selector=selector,
            kind=kind,
            width=out_w,
            height=out_h,
            revision_hash=revision_hash,
            artwork_png=artwork_png,
            result_png=artwork_png,
        )

    if kind == "construction":
        if rendered.construction is None:
            raise PersistenceError(
                "construction observation is unavailable",
                "observation_unavailable",
            )
        legend = _construction_legend_png(rendered.construction, canvas)
        return _publish_measured_result(
            project_root,
            selector=selector,
            kind=kind,
            width=canvas,
            revision_hash=revision_hash,
            artwork_png=artwork_png,
            result_png=legend,
        )

    if kind == "contours":
        contour_png = _contours_png(artwork_png)
        return _publish_measured_result(
            project_root,
            selector=selector,
            kind=kind,
            width=canvas,
            revision_hash=revision_hash,
            artwork_png=artwork_png,
            result_png=contour_png,
        )

    raise PersistenceError(
        f"{kind} observation is unavailable",
        "observation_unavailable",
    )


def _publish_measured_result(
    project_root: Any,
    *,
    selector: str,
    kind: ObservationKind,
    width: int,
    revision_hash: str,
    artwork_png: bytes,
    result_png: bytes,
    height: int | None = None,
) -> dict[str, Any]:
    """Publish artwork (for measurements) and the kind image; build ObservationResult."""
    artwork_published = publish_object(project_root, artwork_png)
    artwork_rgba = _decode_png_rgba(artwork_png)
    report = measure_optical(artwork_rgba, artifact_sha256=artwork_published.sha256)

    if result_png is artwork_png or result_png == artwork_png:
        artifact_sha = artwork_published.sha256
        source_sha: str | None = None
        result_h = height
        if result_h is None:
            result_h = int(artwork_rgba.shape[0])
    else:
        result_published = publish_object(project_root, result_png)
        artifact_sha = result_published.sha256
        source_sha = artwork_published.sha256
        if height is not None:
            result_h = height
        else:
            result_rgba = _decode_png_rgba(result_png)
            result_h = int(result_rgba.shape[0])

    result = ObservationResult(
        schemaVersion=1,
        selector=selector,
        kind=kind,
        width=width,
        height=result_h if kind == "actual-size" else None,
        artifactSha256=artifact_sha,
        sourceArtifactSha256=source_sha,
        revisionHash=revision_hash,
        measurements=report.measurements,
    )
    payload = result.model_dump(mode="json")
    for key in ("height", "sourceArtifactSha256"):
        if payload.get(key) is None:
            payload.pop(key, None)
    payload["ok"] = True
    return payload


def _assert_actual_size_dimensions(
    png_bytes: bytes,
    requested_width: int,
    *,
    expected_width: int | None = None,
    expected_height: int | None = None,
) -> tuple[int, int]:
    """Decode PNG; require native width/height to match the requested output size."""
    rgba = _decode_png_rgba(png_bytes)
    actual_height = int(rgba.shape[0])
    actual_width = int(rgba.shape[1])
    width_ok = actual_width == requested_width
    if expected_width is not None:
        width_ok = width_ok and actual_width == expected_width
    height_ok = actual_height >= 1
    if expected_height is not None:
        height_ok = actual_height == expected_height
    if not width_ok or not height_ok:
        raise PersistenceError(
            (
                "actual-size observation unavailable: "
                f"rendered {actual_width}x{actual_height} "
                f"!= requested {requested_width}"
                + (
                    f"x{expected_height}"
                    if expected_height is not None
                    else f" (width {requested_width})"
                )
            ),
            "observation_unavailable",
        )
    return actual_width, actual_height


def _construction_legend_png(graph: dict[str, Any], width: int) -> bytes:
    """Rasterize a text legend of construction node ids / params / relationships.

    Does not invent geometry or draw the artwork underneath.
    """
    lines: list[str] = [f"schemaVersion: {graph.get('schemaVersion', '')}"]
    nodes = graph.get("nodes")
    if isinstance(nodes, list):
        for node in nodes:
            if not isinstance(node, dict):
                continue
            node_id = node.get("id", "")
            node_kind = node.get("kind", "")
            lines.append(f"{node_id} ({node_kind})")
            parameters = node.get("parameters")
            if isinstance(parameters, dict):
                for key, value in parameters.items():
                    lines.append(f"  {key}={value}")
            children = node.get("children")
            if isinstance(children, list) and children:
                child_ids = ", ".join(str(child) for child in children)
                lines.append(f"  children: {child_ids}")
    relationships = graph.get("relationships")
    if isinstance(relationships, list):
        for rel in relationships:
            lines.append(f"rel: {rel}")
    if len(lines) == 1:
        lines.append("(no nodes)")

    canvas_w = max(1, int(width))
    font = cv2.FONT_HERSHEY_SIMPLEX
    scale = max(0.35, min(0.7, canvas_w / 480.0))
    thickness = 1
    line_gap = max(14, int(18 * scale / 0.5))
    margin = max(8, int(canvas_w * 0.04))
    canvas_h = max(canvas_w, margin * 2 + line_gap * len(lines))
    # Opaque light canvas — legend only, never the artwork PNG.
    bgra = np.full((canvas_h, canvas_w, 4), 245, dtype=np.uint8)
    bgra[:, :, 3] = 255
    y = margin + line_gap
    for line in lines:
        cv2.putText(
            bgra,
            line[:120],
            (margin, y),
            font,
            scale,
            (20, 20, 20, 255),
            thickness,
            cv2.LINE_AA,
        )
        y += line_gap
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise PersistenceError(
            "construction legend PNG encoding failed",
            "render_failed",
        )
    return encoded.tobytes()


def _contours_png(artwork_png: bytes) -> bytes:
    """Build a boundary image from OpenCV contours of the artwork raster."""
    array = np.frombuffer(artwork_png, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise PersistenceError("PNG bytes could not be decoded", "invalid_request")
    bgra = _to_bgra(decoded)
    prepared = prepare_image(bgra, has_icc_profile=False)
    segmented = segment_prepared(prepared)
    height, width = prepared.height, prepared.width
    # Light background + dark stroke so boundaries are visible (never opaque black
    # on black, and never byte-identical to the artwork).
    canvas = np.full((height, width, 4), _CONTOUR_BG, dtype=np.uint8)
    canvas[:, :, 3] = 255
    stroke = (_CONTOUR_STROKE, _CONTOUR_STROKE, _CONTOUR_STROKE, 255)
    drew = False
    for contour in segmented.scene.contours:
        if not contour.points:
            continue
        pts = np.array(contour.points, dtype=np.int32).reshape((-1, 1, 2))
        cv2.polylines(
            canvas,
            [pts],
            isClosed=True,
            color=stroke,
            thickness=1,
            lineType=cv2.LINE_AA,
        )
        drew = True
    if not drew:
        raise PersistenceError(
            "contours observation is unavailable",
            "observation_unavailable",
        )
    ok, encoded = cv2.imencode(".png", canvas)
    if not ok:
        raise PersistenceError(
            "contours PNG encoding failed",
            "render_failed",
        )
    out = encoded.tobytes()
    if out == artwork_png:
        raise PersistenceError(
            "contours observation is unavailable",
            "observation_unavailable",
        )
    return out


def _to_bgra(decoded: np.ndarray) -> np.ndarray:
    if decoded.ndim == 2:
        bgr = cv2.cvtColor(decoded, cv2.COLOR_GRAY2BGR)
        alpha = np.full(bgr.shape[:2], 255, dtype=np.uint8)
        return np.dstack([bgr, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 3:
        alpha = np.full(decoded.shape[:2], 255, dtype=np.uint8)
        return np.dstack([decoded, alpha])
    if decoded.ndim == 3 and decoded.shape[2] == 4:
        return decoded
    raise PersistenceError(f"unsupported image shape {decoded.shape}", "invalid_request")


def _stub_observation(
    project_root: Any,
    *,
    selector: str,
    kind: ObservationKind,
    width: int,
) -> dict[str, Any]:
    png = _stub_png_bytes()
    published = publish_object(project_root, png)
    rgba = _decode_png_rgba(png)
    report = measure_optical(rgba, artifact_sha256=published.sha256)
    height = _STUB_SIZE if kind == "actual-size" else None
    result = ObservationResult(
        schemaVersion=1,
        selector=selector,
        kind=kind,
        width=width,
        height=height,
        artifactSha256=published.sha256,
        revisionHash=_STUB_REVISION,
        measurements=report.measurements,
    )
    payload = result.model_dump(mode="json")
    for key in ("height", "sourceArtifactSha256"):
        if payload.get(key) is None:
            payload.pop(key, None)
    payload["ok"] = True
    payload["stub"] = True
    return payload


def _observe_stub_enabled() -> bool:
    raw = os.environ.get("MOTIF_OBSERVE_STUB", "").strip().lower()
    return raw in {"1", "true", "yes", "on"}


def _stub_png_bytes() -> bytes:
    bgra = np.zeros((_STUB_SIZE, _STUB_SIZE, 4), dtype=np.uint8)
    # Opaque black square — deterministic stub observation artifact.
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise RuntimeError("failed to encode observation stub PNG")
    return encoded.tobytes()


def _decode_png_rgba(data: bytes) -> np.ndarray:
    if not data.startswith(_PNG_SIGNATURE):
        raise PersistenceError(
            "observation render requires PNG bytes",
            "png_required",
        )
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise PersistenceError("PNG bytes could not be decoded", "invalid_request")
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
    raise PersistenceError(f"unsupported image shape {decoded.shape}", "invalid_request")
