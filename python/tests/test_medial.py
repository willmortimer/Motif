"""Advisory medial-axis centerline measurements on synthetic masks."""

from __future__ import annotations

import numpy as np

from motif_server.fitting.medial import measure_centerline


def _horizontal_bar(height: int = 40, width: int = 100, thickness: int = 10) -> np.ndarray:
    """Filled horizontal rectangle (boolean foreground)."""
    mask = np.zeros((height, width), dtype=bool)
    y0 = (height - thickness) // 2
    margin = width // 10
    mask[y0 : y0 + thickness, margin : width - margin] = True
    return mask


def _plus_shape(size: int = 61, arm: int = 9) -> np.ndarray:
    """Axis-aligned plus / cross with a clear junction."""
    mask = np.zeros((size, size), dtype=bool)
    mid = size // 2
    half = arm // 2
    # Horizontal bar.
    mask[mid - half : mid + half + 1, size // 6 : 5 * size // 6] = True
    # Vertical bar.
    mask[size // 6 : 5 * size // 6, mid - half : mid + half + 1] = True
    return mask


def test_horizontal_bar_has_skeleton_and_few_branches() -> None:
    result = measure_centerline(_horizontal_bar())

    assert result["adopted"] is False
    assert result["skeletonPixelCount"] > 0
    assert result["distanceMax"] > 0.0
    # End spurs are reported. A junction still has more of them.
    assert result["branchCount"] < measure_centerline(_plus_shape())["branchCount"]


def test_plus_shape_reports_branch() -> None:
    result = measure_centerline(_plus_shape())

    assert result["adopted"] is False
    assert result["skeletonPixelCount"] > 0
    assert result["branchCount"] >= 1
