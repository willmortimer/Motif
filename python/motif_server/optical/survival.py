"""Raster component survival at small icon sizes.

Evaluates a binary ink mask at 16, 24, and 32 pixels and reports minimum ink
thickness. This is a raster downsample check, not an SVG attribute parse.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np

SURVIVAL_SIZES: tuple[int, ...] = (16, 24, 32)
_AREA_COVERAGE_THRESHOLD = 0.5
_MIN_THICKNESS_AT_SIZE: dict[int, float] = {
    16: 1.25,
    24: 1.1,
    32: 1.0,
}


@dataclass(frozen=True)
class ComponentSurvival:
    """Survival flags per target size plus native minimum ink thickness."""

    survived: dict[int, bool]
    minimum_ink_thickness: float | None
    component_count_before: int
    detail_by_size: dict[int, dict[str, Any]]

    @property
    def survived_at_16(self) -> bool:
        return bool(self.survived.get(16, False))

    def as_detail(self) -> dict[str, Any]:
        return {
            "survived": self.survived_at_16,
            "survivedAt": {str(size): flag for size, flag in self.survived.items()},
            "minimumInkThickness": self.minimum_ink_thickness,
            "componentCountBefore": self.component_count_before,
            "sizes": {
                str(size): detail for size, detail in self.detail_by_size.items()
            },
        }


def assess_component_survival(foreground: np.ndarray) -> ComponentSurvival:
    """Judge whether ink components survive at 16 / 24 / 32 px.

    Uses AREA downsampling with a majority-coverage threshold so a one-pixel
    hairline fails at 16 while a thick disk passes. Also requires a minimum
    effective ink thickness at each target size.
    """
    mask = np.asarray(foreground).astype(bool)
    if mask.ndim != 2:
        raise ValueError("foreground must be a 2D boolean mask")

    before = _component_count(mask)
    min_thickness = _minimum_ink_thickness(mask)
    survived: dict[int, bool] = {}
    detail_by_size: dict[int, dict[str, Any]] = {}

    height, width = mask.shape
    longest = max(height, width, 1)

    for size in SURVIVAL_SIZES:
        if height >= width:
            out_h = size
            out_w = max(1, int(round(width * (size / longest))))
        else:
            out_w = size
            out_h = max(1, int(round(height * (size / longest))))

        # Float coverage in [0, 1]; hairlines average below the majority threshold.
        coverage = cv2.resize(
            mask.astype(np.float32),
            (out_w, out_h),
            interpolation=cv2.INTER_AREA,
        )
        small_fg = coverage >= _AREA_COVERAGE_THRESHOLD
        after = _component_count(small_fg)
        scaled_thickness = (
            None
            if min_thickness is None
            else float(min_thickness) * (size / float(longest))
        )
        thickness_ok = (
            scaled_thickness is not None
            and scaled_thickness >= _MIN_THICKNESS_AT_SIZE[size]
        )
        ok = after >= 1 and thickness_ok and before >= 1
        survived[size] = ok
        detail_by_size[size] = {
            "survived": ok,
            "downsampledWidth": out_w,
            "downsampledHeight": out_h,
            "componentCountAfter": after,
            "scaledInkThickness": scaled_thickness,
            "requiredInkThickness": _MIN_THICKNESS_AT_SIZE[size],
        }

    return ComponentSurvival(
        survived=survived,
        minimum_ink_thickness=min_thickness,
        component_count_before=before,
        detail_by_size=detail_by_size,
    )


def _minimum_ink_thickness(foreground: np.ndarray) -> float | None:
    if not np.any(foreground):
        return None
    distance = cv2.distanceTransform(foreground.astype(np.uint8), cv2.DIST_L2, 5)
    # Local thickness ≈ twice the distance to background; use the max skeleton value.
    peak = float(distance[foreground].max()) if np.any(foreground) else 0.0
    if peak <= 0.0:
        return None
    return 2.0 * peak


def _component_count(foreground: np.ndarray) -> int:
    if not np.any(foreground):
        return 0
    count, _ = cv2.connectedComponents(foreground.astype(np.uint8), connectivity=8)
    return int(count - 1)
