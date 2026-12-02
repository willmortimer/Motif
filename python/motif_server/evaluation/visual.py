"""Raster visual comparison metrics for stored RGBA images.

Compares two same-shaped HxWx4 uint8 RGBA arrays and returns a VisualComparison
with silhouette IoU, boundary Chamfer/Hausdorff, component and hole deltas,
alpha/color differences, and luminance SSIM.
"""

from __future__ import annotations

import hashlib
from typing import Literal

import cv2
import numpy as np
from scipy.ndimage import uniform_filter

from motif_server.contracts.models import (
    ComparisonPurpose,
    VisualComparison,
    VisualMetrics,
)

_IOU_FAIL_THRESHOLD = 0.9
_HAUSDORFF_FAIL_THRESHOLD = 2.0
_SSIM_WIN = 7
_SSIM_C1 = (0.01 * 255.0) ** 2
_SSIM_C2 = (0.03 * 255.0) ** 2


def compare_rasters(
    left: np.ndarray,
    right: np.ndarray,
    *,
    purpose: ComparisonPurpose,
    alignment: str,
    background: str,
    renderer: str,
) -> VisualComparison:
    """Compare two RGBA rasters and return frozen VisualComparison metrics."""
    left_arr = _require_rgba(left, name="left")
    right_arr = _require_rgba(right, name="right")
    if left_arr.shape != right_arr.shape:
        raise ValueError(
            f"raster shape mismatch: left {left_arr.shape} vs right {right_arr.shape}"
        )

    height, width = int(left_arr.shape[0]), int(left_arr.shape[1])
    if width <= 0 or height <= 0:
        raise ValueError("rasters must have positive width and height")

    left_sha = hashlib.sha256(left_arr.tobytes()).hexdigest()
    right_sha = hashlib.sha256(right_arr.tobytes()).hexdigest()

    identical = left_arr.shape == right_arr.shape and bool(np.array_equal(left_arr, right_arr))

    left_mask = left_arr[..., 3] > 0
    right_mask = right_arr[..., 3] > 0

    if identical:
        iou = 1.0
        chamfer = 0.0
        hausdorff = 0.0
        ssim = 1.0
    else:
        iou = _mask_iou(left_mask, right_mask)
        chamfer, hausdorff = _boundary_distances(left_mask, right_mask)
        ssim = _ssim_luminance(left_arr, right_arr)

    component_delta = float(
        abs(_count_components(left_mask) - _count_components(right_mask))
    )
    hole_delta = float(abs(_count_holes(left_mask) - _count_holes(right_mask)))
    alpha_difference = _alpha_difference(left_arr, right_arr)
    color_difference = _color_difference(left_arr, right_arr, left_mask, right_mask)

    failed = _failed_for_purpose(purpose, iou=iou, hausdorff=hausdorff)

    metrics = VisualMetrics(
        iou=float(iou),
        chamfer=float(chamfer),
        hausdorff=float(hausdorff),
        componentDelta=component_delta,
        holeDelta=hole_delta,
        alphaDifference=float(alpha_difference),
        colorDifference=float(color_difference),
        ssim=float(ssim),
    )
    return VisualComparison(
        schemaVersion=1,
        purpose=purpose,
        alignment=alignment,
        width=float(width),
        height=float(height),
        background=background,
        renderer=renderer,
        leftSha256=left_sha,
        rightSha256=right_sha,
        metrics=metrics,
        failed=failed,
    )


def _require_rgba(array: np.ndarray, *, name: str) -> np.ndarray:
    if not isinstance(array, np.ndarray):
        raise TypeError(f"{name} must be a numpy ndarray")
    if array.ndim != 3 or array.shape[2] != 4:
        raise ValueError(f"{name} must have shape HxWx4, got {array.shape}")
    if array.dtype != np.uint8:
        raise ValueError(f"{name} must be dtype uint8, got {array.dtype}")
    return array


def _failed_for_purpose(
    purpose: ComparisonPurpose | Literal["regression", "identity", "reference-fidelity"],
    *,
    iou: float,
    hausdorff: float,
) -> bool:
    # identity and reference-fidelity record metrics as evidence; they do not gate.
    if purpose in {"identity", "reference-fidelity"}:
        return False
    return iou < _IOU_FAIL_THRESHOLD or hausdorff > _HAUSDORFF_FAIL_THRESHOLD


def _mask_iou(left: np.ndarray, right: np.ndarray) -> float:
    intersection = np.logical_and(left, right).sum(dtype=np.float64)
    union = np.logical_or(left, right).sum(dtype=np.float64)
    if union == 0.0:
        return 1.0
    return float(intersection / union)


def _boundary(mask: np.ndarray) -> np.ndarray:
    """One-pixel silhouette edge of a boolean mask."""
    uint8 = mask.astype(np.uint8) * 255
    eroded = cv2.erode(uint8, np.ones((3, 3), np.uint8), iterations=1)
    return (uint8 - eroded) > 0


def _boundary_distances(left_mask: np.ndarray, right_mask: np.ndarray) -> tuple[float, float]:
    left_edge = _boundary(left_mask)
    right_edge = _boundary(right_mask)

    if not left_edge.any() and not right_edge.any():
        return 0.0, 0.0

    height, width = left_mask.shape
    if not left_edge.any() or not right_edge.any():
        # One silhouette is empty: treat as maximally distant for this canvas.
        span = float(max(height, width))
        return span, span

    # distanceTransform: distance to nearest zero → zeros mark the other edge.
    dt_right = cv2.distanceTransform(
        (~right_edge).astype(np.uint8), cv2.DIST_L2, 5
    )
    dt_left = cv2.distanceTransform(
        (~left_edge).astype(np.uint8), cv2.DIST_L2, 5
    )
    d_left_to_right = dt_right[left_edge]
    d_right_to_left = dt_left[right_edge]

    chamfer = 0.5 * (
        float(d_left_to_right.mean()) + float(d_right_to_left.mean())
    )
    hausdorff = float(max(d_left_to_right.max(), d_right_to_left.max()))
    return chamfer, hausdorff


def _count_components(mask: np.ndarray) -> int:
    if not mask.any():
        return 0
    count, _labels = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
    return int(count - 1)


def _count_holes(mask: np.ndarray) -> int:
    """Count background components fully enclosed by foreground."""
    if not mask.any():
        return 0
    background = (~mask).astype(np.uint8)
    count, labels = cv2.connectedComponents(background, connectivity=8)
    if count <= 1:
        return 0

    border_labels = {
        int(v)
        for v in np.concatenate(
            [
                labels[0, :],
                labels[-1, :],
                labels[:, 0],
                labels[:, -1],
            ]
        ).tolist()
    }
    holes = 0
    for label in range(1, count):
        if label not in border_labels:
            holes += 1
    return holes


def _alpha_difference(left: np.ndarray, right: np.ndarray) -> float:
    diff = np.abs(
        left[..., 3].astype(np.float64) - right[..., 3].astype(np.float64)
    )
    return float(diff.mean() / 255.0)


def _color_difference(
    left: np.ndarray,
    right: np.ndarray,
    left_mask: np.ndarray,
    right_mask: np.ndarray,
) -> float:
    overlap = np.logical_and(left_mask, right_mask)
    if not overlap.any():
        return 0.0
    left_rgb = left[..., :3].astype(np.float64)
    right_rgb = right[..., :3].astype(np.float64)
    per_pixel = np.abs(left_rgb[overlap] - right_rgb[overlap]).mean(axis=1)
    return float(per_pixel.mean() / 255.0)


def _luminance(rgba: np.ndarray) -> np.ndarray:
    """Premultiplied BT.601 luminance so an alpha notch changes appearance."""
    rgb = rgba[..., :3].astype(np.float64)
    alpha = rgba[..., 3].astype(np.float64) / 255.0
    premul = rgb * alpha[..., None]
    return 0.299 * premul[..., 0] + 0.587 * premul[..., 1] + 0.114 * premul[..., 2]


def _ssim_luminance(left: np.ndarray, right: np.ndarray) -> float:
    """Windowed SSIM on BT.601 luminance; exactly 1.0 when arrays are equal."""
    if np.array_equal(left, right):
        return 1.0

    x = _luminance(left)
    y = _luminance(right)
    height, width = x.shape
    win = min(_SSIM_WIN, height, width)
    if win < 2:
        # Degenerate tiny images: fall back to global moments.
        return _ssim_from_moments(x, y, x.mean(), y.mean(), x.var(), y.var(), ((x - x.mean()) * (y - y.mean())).mean())

    if win % 2 == 0:
        win -= 1
    if win < 3:
        mu_x = float(x.mean())
        mu_y = float(y.mean())
        return _ssim_from_moments(
            x,
            y,
            mu_x,
            mu_y,
            float(x.var()),
            float(y.var()),
            float(((x - mu_x) * (y - mu_y)).mean()),
        )

    mu_x = uniform_filter(x, size=win, mode="reflect")
    mu_y = uniform_filter(y, size=win, mode="reflect")
    mu_x2 = mu_x * mu_x
    mu_y2 = mu_y * mu_y
    mu_xy = mu_x * mu_y
    sigma_x2 = uniform_filter(x * x, size=win, mode="reflect") - mu_x2
    sigma_y2 = uniform_filter(y * y, size=win, mode="reflect") - mu_y2
    sigma_xy = uniform_filter(x * y, size=win, mode="reflect") - mu_xy

    numerator = (2.0 * mu_xy + _SSIM_C1) * (2.0 * sigma_xy + _SSIM_C2)
    denominator = (mu_x2 + mu_y2 + _SSIM_C1) * (sigma_x2 + sigma_y2 + _SSIM_C2)
    map_ssim = numerator / denominator
    return float(np.clip(map_ssim.mean(), -1.0, 1.0))


def _ssim_from_moments(
    _x: np.ndarray,
    _y: np.ndarray,
    mu_x: float,
    mu_y: float,
    sigma_x2: float,
    sigma_y2: float,
    sigma_xy: float,
) -> float:
    numerator = (2.0 * mu_x * mu_y + _SSIM_C1) * (2.0 * sigma_xy + _SSIM_C2)
    denominator = (mu_x * mu_x + mu_y * mu_y + _SSIM_C1) * (sigma_x2 + sigma_y2 + _SSIM_C2)
    return float(numerator / denominator)
