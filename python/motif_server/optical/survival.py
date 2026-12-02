"""Raster component survival at small icon sizes.

Evaluates a binary ink mask at 16, 24, and 32 pixels and reports minimum ink
thickness from a skeleton-sampled distance transform. This is a raster
downsample check, not an SVG attribute parse. Results are advisory.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import cv2
import numpy as np
from skimage.morphology import skeletonize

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
    thickness_distribution: dict[str, Any] | None
    component_count_before: int
    hole_count_before: int
    detail_by_size: dict[int, dict[str, Any]]

    @property
    def survived_at_16(self) -> bool:
        return bool(self.survived.get(16, False))

    def as_detail(self) -> dict[str, Any]:
        return {
            "survived": self.survived_at_16,
            "survivedAt": {str(size): flag for size, flag in self.survived.items()},
            "minimumInkThickness": self.minimum_ink_thickness,
            "thicknessDistribution": self.thickness_distribution,
            "componentCountBefore": self.component_count_before,
            "holeCountBefore": self.hole_count_before,
            "sizes": {
                str(size): detail for size, detail in self.detail_by_size.items()
            },
        }


def assess_component_survival(foreground: np.ndarray) -> ComponentSurvival:
    """Judge whether ink components survive at 16 / 24 / 32 px.

    Uses AREA downsampling with a majority-coverage threshold so a one-pixel
    hairline fails at 16 while a thick disk passes. Requires every native
    connected component to still produce ink after downsampling (a thick ring
    with a vanished inner mark fails even if the ring remains), and a minimum
    effective ink thickness at each target size. Hole counts are reported
    before/after; a lost hole also fails survival.
    """
    mask = np.asarray(foreground).astype(bool)
    if mask.ndim != 2:
        raise ValueError("foreground must be a 2D boolean mask")

    labels, before = _label_components(mask)
    holes_before = _hole_count(mask)
    min_thickness, thickness_distribution = _thickness_from_skeleton(mask)
    survived: dict[int, bool] = {}
    detail_by_size: dict[int, dict[str, Any]] = {}

    height, width = mask.shape
    longest = max(height, width, 1)
    component_labels = list(range(1, before + 1))

    for size in SURVIVAL_SIZES:
        out_h, out_w = _target_shape(height, width, size, longest)
        small_fg = _downsample_mask(mask, out_w=out_w, out_h=out_h)
        after = _component_count(small_fg)
        holes_after = _hole_count(small_fg)

        per_component: list[dict[str, Any]] = []
        all_components_ok = before >= 1
        for label in component_labels:
            component_mask = labels == label
            small_component = _downsample_mask(component_mask, out_w=out_w, out_h=out_h)
            component_ok = bool(np.any(small_component))
            per_component.append(
                {
                    "label": int(label),
                    "survived": component_ok,
                    "areaBefore": int(np.count_nonzero(component_mask)),
                    "areaAfter": int(np.count_nonzero(small_component)),
                }
            )
            if not component_ok:
                all_components_ok = False

        scaled_thickness = (
            None
            if min_thickness is None
            else float(min_thickness) * (size / float(longest))
        )
        thickness_ok = (
            scaled_thickness is not None
            and scaled_thickness >= _MIN_THICKNESS_AT_SIZE[size]
        )
        holes_ok = holes_after >= holes_before
        # Not "≥1 component remains": every native component must still paint,
        # and holes must not vanish (ring filling in fails).
        ok = all_components_ok and thickness_ok and holes_ok
        survived[size] = ok
        detail_by_size[size] = {
            "survived": ok,
            "downsampledWidth": out_w,
            "downsampledHeight": out_h,
            "componentCountAfter": after,
            "holeCountBefore": holes_before,
            "holeCountAfter": holes_after,
            "components": per_component,
            "allComponentsSurvived": all_components_ok,
            "holesSurvived": holes_ok,
            "scaledInkThickness": scaled_thickness,
            "requiredInkThickness": _MIN_THICKNESS_AT_SIZE[size],
        }

    return ComponentSurvival(
        survived=survived,
        minimum_ink_thickness=min_thickness,
        thickness_distribution=thickness_distribution,
        component_count_before=before,
        hole_count_before=holes_before,
        detail_by_size=detail_by_size,
    )


def _thickness_from_skeleton(
    foreground: np.ndarray,
) -> tuple[float | None, dict[str, Any] | None]:
    """Minimum local ink thickness from DT sampled on a morphological skeleton.

    Local thickness ≈ 2 × distance-to-background. Samples are taken only on
    medial (skeleton) pixels so the reported minimum is the thin end of the
    feature set — not ``2 * max(distanceTransform)``, which is the thickest
    region.

    Method: OpenCV L2 distance transform + ``skimage.morphology.skeletonize``
    (Lee morphological thinning). This is an advisory raster estimate, not
    true vector stroke width or an exact geometric medial axis.
    """
    if not np.any(foreground):
        return None, None

    distance = cv2.distanceTransform(foreground.astype(np.uint8), cv2.DIST_L2, 5)
    skeleton = skeletonize(foreground.astype(bool))
    if np.any(skeleton):
        samples = 2.0 * distance[skeleton]
    else:
        # Degenerate masks: fall back to all foreground distance samples.
        samples = 2.0 * distance[foreground]
    if samples.size == 0:
        return None, None

    distribution: dict[str, Any] = {
        "min": float(np.min(samples)),
        "p10": float(np.percentile(samples, 10)),
        "median": float(np.median(samples)),
        "p90": float(np.percentile(samples, 90)),
        "max": float(np.max(samples)),
        "count": int(samples.size),
        "method": "distance-on-morphological-skeleton",
    }
    # Thin end of the skeleton-sampled distribution.
    return distribution["min"], distribution


def _minimum_ink_thickness(foreground: np.ndarray) -> float | None:
    """Return the thin-end skeleton-sampled ink thickness, or None if empty."""
    minimum, _ = _thickness_from_skeleton(foreground)
    return minimum


def _target_shape(
    height: int, width: int, size: int, longest: int
) -> tuple[int, int]:
    if height >= width:
        out_h = size
        out_w = max(1, int(round(width * (size / longest))))
    else:
        out_w = size
        out_h = max(1, int(round(height * (size / longest))))
    return out_h, out_w


def _downsample_mask(
    mask: np.ndarray, *, out_w: int, out_h: int
) -> np.ndarray:
    # Float coverage in [0, 1]; hairlines average below the majority threshold.
    coverage = cv2.resize(
        mask.astype(np.float32),
        (out_w, out_h),
        interpolation=cv2.INTER_AREA,
    )
    return coverage >= _AREA_COVERAGE_THRESHOLD


def _label_components(foreground: np.ndarray) -> tuple[np.ndarray, int]:
    if not np.any(foreground):
        return np.zeros(foreground.shape, dtype=np.int32), 0
    count, labels = cv2.connectedComponents(
        foreground.astype(np.uint8), connectivity=8
    )
    return labels, int(count - 1)


def _component_count(foreground: np.ndarray) -> int:
    if not np.any(foreground):
        return 0
    count, _ = cv2.connectedComponents(foreground.astype(np.uint8), connectivity=8)
    return int(count - 1)


def _hole_count(foreground: np.ndarray) -> int:
    """Count holes via OpenCV CCOMP hierarchy (contours with a parent)."""
    if not np.any(foreground):
        return 0
    _contours, hierarchy = cv2.findContours(
        foreground.astype(np.uint8),
        cv2.RETR_CCOMP,
        cv2.CHAIN_APPROX_SIMPLE,
    )
    if hierarchy is None:
        return 0
    # hierarchy[0, i, 3] is parent index; holes have parent >= 0.
    return int(np.count_nonzero(hierarchy[0, :, 3] >= 0))
