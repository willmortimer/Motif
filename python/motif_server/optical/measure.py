"""Advisory optical measurements from a stored RGBA raster.

These are raster / inferred heuristics for human and agent review. They are
never exact geometry. ``detail`` carries structured numbers; ``value`` is a
scalar summary and may be null when a metric does not apply.
"""

from __future__ import annotations

import math
from typing import Any

import cv2
import numpy as np

from motif_server.contracts.models import OpticalMeasurement, OpticalReport

_ALPHA_THRESHOLD = 0
_CIRCULARITY_MIN = 0.85
_ASPECT_TOLERANCE = 0.15
_SMALL_SIZE_PX = 16


def measure_optical(image: np.ndarray, *, artifact_sha256: str) -> OpticalReport:
    """Compute advisory optical measurements for one HxWx4 uint8 RGBA image."""
    rgba = _require_rgba(image)
    height, width = rgba.shape[:2]
    alpha = rgba[:, :, 3].astype(np.float64)
    foreground = alpha > _ALPHA_THRESHOLD
    measurements = [
        _ink_centroid(alpha, width=width, height=height),
        _mass_quadrants(alpha, width=width, height=height),
        _stroke_weight(foreground),
        _gap_width(foreground),
        _overshoot(foreground),
        _small_size_survival(alpha, foreground),
    ]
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


def _gap_width(foreground: np.ndarray) -> OpticalMeasurement:
    if not np.any(foreground):
        return OpticalMeasurement(
            name="gap-width",
            value=None,
            unit="px",
            certainty="inferred",
            detail={"componentCount": 0},
        )

    component_count, labels = cv2.connectedComponents(
        foreground.astype(np.uint8), connectivity=8
    )
    # Label 0 is background.
    ink_components = component_count - 1
    if ink_components < 2:
        return OpticalMeasurement(
            name="gap-width",
            value=None,
            unit="px",
            certainty="raster",
            detail={"componentCount": ink_components},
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
            detail={"componentCount": ink_components},
        )

    return OpticalMeasurement(
        name="gap-width",
        value=min_gap,
        unit="px",
        certainty="raster",
        detail={"componentCount": ink_components, "minGap": min_gap},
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


def _small_size_survival(alpha: np.ndarray, foreground: np.ndarray) -> OpticalMeasurement:
    height, width = alpha.shape
    before_count = _component_count(foreground)

    if before_count == 0:
        return OpticalMeasurement(
            name="small-size-survival",
            value=None,
            unit="flag",
            certainty="inferred",
            detail={
                "survived": False,
                "downsampledSize": _SMALL_SIZE_PX,
                "componentCountBefore": 0,
                "componentCountAfter": 0,
            },
        )

    # Preserve aspect: longest side becomes 16px.
    if height >= width:
        out_h = _SMALL_SIZE_PX
        out_w = max(1, int(round(width * (_SMALL_SIZE_PX / height))))
    else:
        out_w = _SMALL_SIZE_PX
        out_h = max(1, int(round(height * (_SMALL_SIZE_PX / width))))

    # AREA downsample averages coverage so tiny features can vanish.
    small = cv2.resize(
        alpha.astype(np.float32),
        (out_w, out_h),
        interpolation=cv2.INTER_AREA,
    )
    small_fg = small > _ALPHA_THRESHOLD
    after_count = _component_count(small_fg)
    survived = after_count >= 1
    return OpticalMeasurement(
        name="small-size-survival",
        value=1.0 if survived else 0.0,
        unit="flag",
        certainty="raster",
        detail={
            "survived": survived,
            "downsampledSize": _SMALL_SIZE_PX,
            "downsampledWidth": out_w,
            "downsampledHeight": out_h,
            "componentCountBefore": before_count,
            "componentCountAfter": after_count,
        },
    )


def _component_count(foreground: np.ndarray) -> int:
    if not np.any(foreground):
        return 0
    count, _ = cv2.connectedComponents(foreground.astype(np.uint8), connectivity=8)
    return int(count - 1)
