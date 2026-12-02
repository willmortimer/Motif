"""Advisory optical measurements from a stored RGBA raster.

These are raster / inferred heuristics for human and agent review. They are
never exact geometry. ``detail`` carries structured numbers; ``value`` is a
scalar summary and may be null when a metric does not apply.
"""

from __future__ import annotations

import math
import re
from typing import Any

import cv2
import numpy as np

from motif_server.contracts.models import AnalysisMode, OpticalMeasurement, OpticalReport
from motif_server.optical.survival import assess_component_survival

_ALPHA_THRESHOLD = 0
_CIRCULARITY_MIN = 0.85
_ASPECT_TOLERANCE = 0.15
_LUMINANCE_DELTA = 12.0
_COLOR_REGION_DELTA = 28.0
_HEX_RE = re.compile(
    r"^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$"
)


def measure_optical(
    image: np.ndarray,
    *,
    artifact_sha256: str,
    analysis_mode: AnalysisMode = "alpha",
    background: str | tuple[int, ...] | list[int] | None = None,
) -> OpticalReport:
    """Compute advisory optical measurements for one HxWx4 uint8 RGBA image.

    ``analysis_mode`` selects how foreground ink is derived:

    - ``alpha`` (default): nonzero alpha
    - ``luminance``: composite over ``background``, then luminance delta
    - ``color-region``: non-background color clusters
    - ``named-component``: same mask as alpha, with component count emphasized
    """
    rgba = _require_rgba(image)
    height, width = rgba.shape[:2]
    mode: AnalysisMode = analysis_mode
    if mode not in {"alpha", "luminance", "color-region", "named-component"}:
        raise ValueError(f"unsupported analysis_mode {analysis_mode!r}")

    foreground, mode_detail = _foreground_for_mode(
        rgba,
        mode=mode,
        background=background,
    )
    # Mass / centroid still use alpha when present; luminance modes fall back
    # to a binary mass field derived from the foreground mask.
    alpha = rgba[:, :, 3].astype(np.float64)
    if mode == "alpha":
        mass = alpha
    else:
        mass = foreground.astype(np.float64) * 255.0

    measurements = [
        _ink_centroid(mass, width=width, height=height),
        _mass_quadrants(mass, width=width, height=height),
        _stroke_weight(foreground),
        _gap_width(foreground, named=(mode == "named-component")),
        _overshoot(foreground),
        _small_size_survival(foreground),
    ]
    if mode_detail:
        # Attach analysis provenance on the first measurement without changing names.
        first = measurements[0]
        detail = dict(first.detail)
        detail["analysisMode"] = mode
        detail.update(mode_detail)
        measurements[0] = OpticalMeasurement(
            name=first.name,
            value=first.value,
            unit=first.unit,
            certainty=first.certainty,
            detail=detail,
        )
    return OpticalReport(
        schemaVersion=1,
        artifactSha256=artifact_sha256,
        measurements=measurements,
    )


def _require_rgba(image: np.ndarray) -> np.ndarray:
    if not isinstance(image, np.ndarray):
        raise TypeError("image must be a numpy ndarray")
    if image.ndim != 3 or image.shape[2] != 4:
        raise ValueError("image must be HxWx4 RGBA")
    if image.dtype != np.uint8:
        raise ValueError("image dtype must be uint8")
    return image


def _foreground_for_mode(
    rgba: np.ndarray,
    *,
    mode: AnalysisMode,
    background: str | tuple[int, ...] | list[int] | None,
) -> tuple[np.ndarray, dict[str, Any]]:
    if mode == "alpha" or mode == "named-component":
        foreground = rgba[:, :, 3] > _ALPHA_THRESHOLD
        detail: dict[str, Any] = {}
        if mode == "named-component":
            detail["componentCount"] = _component_count(foreground)
        return foreground, detail

    if mode == "luminance":
        bg = _parse_background(background, default=(255, 255, 255))
        composed = _composite_rgb(rgba, bg)
        lum = _bt601_luminance(composed)
        bg_lum = _bt601_luminance(np.array([[bg]], dtype=np.uint8))[0, 0]
        foreground = np.abs(lum - bg_lum) >= _LUMINANCE_DELTA
        return foreground, {"background": list(bg), "luminanceDelta": _LUMINANCE_DELTA}

    if mode == "color-region":
        bg = _parse_background(background, default=(255, 255, 255))
        composed = _composite_rgb(rgba, bg)
        diff = np.linalg.norm(composed.astype(np.float64) - np.asarray(bg, dtype=np.float64), axis=2)
        foreground = diff >= _COLOR_REGION_DELTA
        return foreground, {
            "background": list(bg),
            "colorRegionDelta": _COLOR_REGION_DELTA,
        }

    raise ValueError(f"unsupported analysis_mode {mode!r}")


def _parse_background(
    background: str | tuple[int, ...] | list[int] | None,
    *,
    default: tuple[int, int, int],
) -> tuple[int, int, int]:
    if background is None:
        return default
    if isinstance(background, (tuple, list)):
        if len(background) != 3:
            raise ValueError("background RGB must have three channels")
        return (int(background[0]), int(background[1]), int(background[2]))
    if not isinstance(background, str):
        raise TypeError("background must be a hex string or RGB triple")
    text = background.strip()
    match = _HEX_RE.match(text)
    if match:
        hex_body = match.group(1)
        if len(hex_body) == 3:
            hex_body = "".join(ch * 2 for ch in hex_body)
        return (
            int(hex_body[0:2], 16),
            int(hex_body[2:4], 16),
            int(hex_body[4:6], 16),
        )
    rgb = re.match(
        r"^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$",
        text,
        flags=re.IGNORECASE,
    )
    if rgb:
        return (int(rgb.group(1)), int(rgb.group(2)), int(rgb.group(3)))
    raise ValueError(f"unsupported background color {background!r}")


def _composite_rgb(rgba: np.ndarray, background: tuple[int, int, int]) -> np.ndarray:
    rgb = rgba[:, :, :3].astype(np.float64)
    alpha = rgba[:, :, 3].astype(np.float64) / 255.0
    bg = np.asarray(background, dtype=np.float64)
    composed = rgb * alpha[..., None] + bg * (1.0 - alpha[..., None])
    return np.clip(composed, 0, 255).astype(np.uint8)


def _bt601_luminance(rgb: np.ndarray) -> np.ndarray:
    arr = rgb.astype(np.float64)
    return 0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]


def _ink_centroid(alpha: np.ndarray, *, width: int, height: int) -> OpticalMeasurement:
    total = float(alpha.sum())
    if total <= 0.0 or width <= 0 or height <= 0:
        return OpticalMeasurement(
            name="ink-centroid",
            value=None,
            unit="normalized",
            certainty="inferred",
            detail={"x": None, "y": None, "mass": 0.0},
        )

    rows = np.arange(height, dtype=np.float64)[:, None]
    cols = np.arange(width, dtype=np.float64)[None, :]
    # Pixel-center coordinates normalized into [0, 1].
    cx = float((alpha * (cols + 0.5)).sum() / total / width)
    cy = float((alpha * (rows + 0.5)).sum() / total / height)
    offset = math.hypot(cx - 0.5, cy - 0.5)
    return OpticalMeasurement(
        name="ink-centroid",
        value=offset,
        unit="normalized",
        certainty="raster",
        detail={"x": cx, "y": cy, "mass": total},
    )


def _mass_quadrants(alpha: np.ndarray, *, width: int, height: int) -> OpticalMeasurement:
    mid_y = height // 2
    mid_x = width // 2
    top_left = float(alpha[:mid_y, :mid_x].sum())
    top_right = float(alpha[:mid_y, mid_x:].sum())
    bottom_left = float(alpha[mid_y:, :mid_x].sum())
    bottom_right = float(alpha[mid_y:, mid_x:].sum())
    total = top_left + top_right + bottom_left + bottom_right
    left = top_left + bottom_left
    left_fraction = (left / total) if total > 0.0 else None
    return OpticalMeasurement(
        name="mass-quadrants",
        value=left_fraction,
        unit="alpha-sum",
        certainty="raster",
        detail={
            "topLeft": top_left,
            "topRight": top_right,
            "bottomLeft": bottom_left,
            "bottomRight": bottom_right,
            "total": total,
        },
    )


def _stroke_weight(foreground: np.ndarray) -> OpticalMeasurement:
    if not np.any(foreground):
        return OpticalMeasurement(
            name="stroke-weight",
            value=None,
            unit="px",
            certainty="inferred",
            detail={},
        )

    fg_u8 = foreground.astype(np.uint8)
    distance = cv2.distanceTransform(fg_u8, cv2.DIST_L2, 5)
    # Local thickness approximates twice the distance-to-background.
    thickness = 2.0 * distance[foreground]
    if thickness.size == 0:
        return OpticalMeasurement(
            name="stroke-weight",
            value=None,
            unit="px",
            certainty="inferred",
            detail={},
        )

    hist_bins = 16
    hist, edges = np.histogram(thickness, bins=hist_bins)
    detail: dict[str, Any] = {
        "mean": float(thickness.mean()),
        "median": float(np.median(thickness)),
        "p10": float(np.percentile(thickness, 10)),
        "p90": float(np.percentile(thickness, 90)),
        "max": float(thickness.max()),
        "histogram": {
            "counts": [int(v) for v in hist.tolist()],
            "edges": [float(v) for v in edges.tolist()],
        },
    }
    return OpticalMeasurement(
        name="stroke-weight",
        value=detail["median"],
        unit="px",
        certainty="raster",
        detail=detail,
    )


def _gap_width(foreground: np.ndarray, *, named: bool = False) -> OpticalMeasurement:
    if not np.any(foreground):
        detail: dict[str, Any] = {"componentCount": 0}
        if named:
            detail["namedComponents"] = []
        return OpticalMeasurement(
            name="gap-width",
            value=None,
            unit="px",
            certainty="inferred",
            detail=detail,
        )

    component_count, labels = cv2.connectedComponents(
        foreground.astype(np.uint8), connectivity=8
    )
    # Label 0 is background.
    ink_components = component_count - 1
    detail = {"componentCount": ink_components}
    if named:
        detail["namedComponents"] = [f"component-{label}" for label in range(1, component_count)]
    if ink_components < 2:
        return OpticalMeasurement(
            name="gap-width",
            value=None,
            unit="px",
            certainty="raster",
            detail=detail,
        )

    min_gap = math.inf
    for label in range(1, component_count):
        mask = labels == label
        # Distance from this component into the rest of the image.
        dist = cv2.distanceTransform((~mask).astype(np.uint8), cv2.DIST_L2, 5)
        others = (labels > 0) & (labels != label)
        if not np.any(others):
            continue
        min_gap = min(min_gap, float(dist[others].min()))

    if not math.isfinite(min_gap):
        return OpticalMeasurement(
            name="gap-width",
            value=None,
            unit="px",
            certainty="inferred",
            detail=detail,
        )

    detail["minGap"] = min_gap
    return OpticalMeasurement(
        name="gap-width",
        value=min_gap,
        unit="px",
        certainty="raster",
        detail=detail,
    )


def _overshoot(foreground: np.ndarray) -> OpticalMeasurement:
    if not np.any(foreground):
        return OpticalMeasurement(
            name="overshoot",
            value=None,
            unit="px",
            certainty="inferred",
            detail={},
        )

    fg_u8 = foreground.astype(np.uint8)
    contours, _ = cv2.findContours(fg_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not contours:
        return OpticalMeasurement(
            name="overshoot",
            value=None,
            unit="px",
            certainty="inferred",
            detail={},
        )

    contour = max(contours, key=cv2.contourArea)
    area = float(cv2.contourArea(contour))
    perimeter = float(cv2.arcLength(contour, True))
    if area <= 0.0 or perimeter <= 0.0:
        return OpticalMeasurement(
            name="overshoot",
            value=None,
            unit="px",
            certainty="inferred",
            detail={"area": area, "perimeter": perimeter},
        )

    x, y, w, h = cv2.boundingRect(contour)
    vertical_extent = float(h)
    horizontal_extent = float(w)
    aspect = horizontal_extent / vertical_extent if vertical_extent > 0 else 0.0
    circularity = (4.0 * math.pi * area) / (perimeter * perimeter)
    circle_like = circularity >= _CIRCULARITY_MIN and abs(aspect - 1.0) <= _ASPECT_TOLERANCE
    square_side = math.sqrt(area)
    overshoot = vertical_extent - square_side
    detail: dict[str, Any] = {
        "area": area,
        "perimeter": perimeter,
        "circularity": circularity,
        "aspect": aspect,
        "verticalExtent": vertical_extent,
        "horizontalExtent": horizontal_extent,
        "squareSide": square_side,
        "bounds": {"x": int(x), "y": int(y), "width": int(w), "height": int(h)},
        "circleLike": circle_like,
    }
    if not circle_like:
        return OpticalMeasurement(
            name="overshoot",
            value=None,
            unit="px",
            certainty="inferred",
            detail=detail,
        )

    return OpticalMeasurement(
        name="overshoot",
        value=overshoot,
        unit="px",
        certainty="inferred",
        detail=detail,
    )


def _small_size_survival(foreground: np.ndarray) -> OpticalMeasurement:
    report = assess_component_survival(foreground)
    detail = report.as_detail()
    detail["downsampledSize"] = 16
    if report.component_count_before == 0:
        return OpticalMeasurement(
            name="small-size-survival",
            value=None,
            unit="flag",
            certainty="inferred",
            detail=detail,
        )
    return OpticalMeasurement(
        name="small-size-survival",
        value=1.0 if report.survived_at_16 else 0.0,
        unit="flag",
        certainty="raster",
        detail=detail,
    )


def _component_count(foreground: np.ndarray) -> int:
    if not np.any(foreground):
        return 0
    count, _ = cv2.connectedComponents(foreground.astype(np.uint8), connectivity=8)
    return int(count - 1)
