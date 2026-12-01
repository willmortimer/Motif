"""Unit tests for evaluation.visual.compare_rasters metrics."""

from __future__ import annotations

import hashlib

import numpy as np
import pytest

from motif_server.evaluation.visual import compare_rasters


def _blank(h: int = 32, w: int = 32) -> np.ndarray:
    return np.zeros((h, w, 4), dtype=np.uint8)


def _opaque_rect(
    h: int,
    w: int,
    *,
    y0: int,
    y1: int,
    x0: int,
    x1: int,
    rgb: tuple[int, int, int] = (20, 40, 60),
) -> np.ndarray:
    image = _blank(h, w)
    image[y0:y1, x0:x1, 0] = rgb[0]
    image[y0:y1, x0:x1, 1] = rgb[1]
    image[y0:y1, x0:x1, 2] = rgb[2]
    image[y0:y1, x0:x1, 3] = 255
    return image


def _sha(array: np.ndarray) -> str:
    return hashlib.sha256(array.tobytes()).hexdigest()


def test_identical_pixels_perfect_metrics_even_for_regression() -> None:
    left = _opaque_rect(24, 24, y0=4, y1=20, x0=4, x1=20)
    right = left.copy()

    result = compare_rasters(
        left,
        right,
        purpose="regression",
        alignment="pixel",
        background="transparent",
        renderer="test-renderer",
    )

    assert result.schemaVersion == 1
    assert result.purpose == "regression"
    assert result.alignment == "pixel"
    assert result.width == 24.0
    assert result.height == 24.0
    assert result.background == "transparent"
    assert result.renderer == "test-renderer"
    assert result.leftSha256 == _sha(left)
    assert result.rightSha256 == _sha(right)
    assert result.leftSha256 == result.rightSha256
    assert result.failed is False
    assert result.metrics.iou == 1.0
    assert result.metrics.chamfer == 0.0
    assert result.metrics.hausdorff == 0.0
    assert result.metrics.componentDelta == 0.0
    assert result.metrics.holeDelta == 0.0
    assert result.metrics.alphaDifference == 0.0
    assert result.metrics.colorDifference == 0.0
    assert result.metrics.ssim == 1.0


def test_identity_purpose_never_fails_on_large_diff() -> None:
    left = _opaque_rect(32, 32, y0=2, y1=30, x0=2, x1=30)
    right = _blank(32, 32)
    right[8:12, 8:12] = (200, 10, 10, 255)

    result = compare_rasters(
        left,
        right,
        purpose="identity",
        alignment="none",
        background="#000000",
        renderer="resvg",
    )

    assert result.purpose == "identity"
    assert result.failed is False
    assert result.metrics.iou < 0.9
    assert result.metrics.hausdorff > 2.0
    assert result.leftSha256 != result.rightSha256


def test_regression_fails_when_iou_below_threshold() -> None:
    left = _opaque_rect(40, 40, y0=2, y1=38, x0=2, x1=38)
    right = _opaque_rect(40, 40, y0=18, y1=22, x0=18, x1=22)

    result = compare_rasters(
        left,
        right,
        purpose="regression",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )

    assert result.metrics.iou < 0.9
    assert result.failed is True


def test_one_pixel_notch_keeps_high_iou_and_hausdorff_about_one() -> None:
    left = _opaque_rect(32, 32, y0=8, y1=24, x0=8, x1=24)
    right = left.copy()
    # Carve a single opaque edge pixel out of the right silhouette.
    right[8, 16, 3] = 0

    result = compare_rasters(
        left,
        right,
        purpose="regression",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )

    assert result.failed is False
    assert result.metrics.iou > 0.99
    assert result.metrics.hausdorff == pytest.approx(1.0, abs=0.05)
    assert result.metrics.chamfer >= 0.0
    assert result.metrics.ssim < 1.0
    assert result.metrics.alphaDifference > 0.0


def test_component_and_hole_deltas() -> None:
    left = _blank(48, 48)
    # One filled ring (foreground with one enclosed hole).
    left[8:40, 8:40, :] = (10, 10, 10, 255)
    left[16:32, 16:32, :] = (0, 0, 0, 0)

    right = _blank(48, 48)
    # Two solid blobs, no holes.
    right[6:18, 6:18, :] = (10, 10, 10, 255)
    right[28:42, 28:42, :] = (10, 10, 10, 255)

    result = compare_rasters(
        left,
        right,
        purpose="identity",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )

    assert result.metrics.componentDelta == 1.0  # 1 vs 2
    assert result.metrics.holeDelta == 1.0  # 1 vs 0
    assert result.failed is False


def test_color_difference_on_overlapping_opaque_pixels() -> None:
    left = _opaque_rect(16, 16, y0=2, y1=14, x0=2, x1=14, rgb=(0, 0, 0))
    right = _opaque_rect(16, 16, y0=2, y1=14, x0=2, x1=14, rgb=(255, 255, 255))

    result = compare_rasters(
        left,
        right,
        purpose="regression",
        alignment="pixel",
        background="transparent",
        renderer="test",
    )

    assert result.metrics.iou == 1.0
    assert result.metrics.hausdorff == 0.0
    assert result.metrics.colorDifference == pytest.approx(1.0)
    assert result.metrics.alphaDifference == 0.0
    assert result.failed is False


def test_rejects_mismatched_shapes() -> None:
    left = _blank(8, 8)
    right = _blank(8, 10)
    with pytest.raises(ValueError, match="shape mismatch"):
        compare_rasters(
            left,
            right,
            purpose="regression",
            alignment="pixel",
            background="transparent",
            renderer="test",
        )
