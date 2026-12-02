"""Raster component survival: hairline fails at 16px, bold disk passes."""

from __future__ import annotations

import numpy as np

from motif_server.optical.measure import measure_optical
from motif_server.optical.survival import SURVIVAL_SIZES, assess_component_survival

_ZERO_SHA = "0" * 64


def _hairline_mask(size: int = 128) -> np.ndarray:
    """One-pixel horizontal hairline across a transparent canvas."""
    image = np.zeros((size, size, 4), dtype=np.uint8)
    row = size // 2
    image[row, :, :] = (0, 0, 0, 255)
    return image


def _bold_disk(size: int = 128, radius: int = 40) -> np.ndarray:
    image = np.zeros((size, size, 4), dtype=np.uint8)
    yy, xx = np.ogrid[:size, :size]
    center = (size - 1) / 2.0
    mask = (xx - center) ** 2 + (yy - center) ** 2 <= radius**2
    image[mask] = (0, 0, 0, 255)
    return image


def _ring_with_inner_mark(
    size: int = 128,
    *,
    outer_radius: int = 50,
    inner_radius: int = 32,
    mark_radius: int = 3,
) -> np.ndarray:
    """Thick annulus plus a small centered mark (two ink components, one hole)."""
    image = np.zeros((size, size, 4), dtype=np.uint8)
    yy, xx = np.ogrid[:size, :size]
    center = (size - 1) / 2.0
    r2 = (xx - center) ** 2 + (yy - center) ** 2
    ring = (r2 <= outer_radius**2) & (r2 >= inner_radius**2)
    mark = r2 <= mark_radius**2
    image[ring | mark] = (0, 0, 0, 255)
    return image


def test_hairline_fails_at_16_bold_disk_passes() -> None:
    hair = _hairline_mask()
    hair_fg = hair[:, :, 3] > 0
    hair_report = assess_component_survival(hair_fg)
    assert SURVIVAL_SIZES == (16, 24, 32)
    assert hair_report.survived_at_16 is False
    assert hair_report.survived[16] is False
    assert hair_report.minimum_ink_thickness is not None
    assert hair_report.minimum_ink_thickness <= 2.0
    assert hair_report.thickness_distribution is not None
    assert hair_report.thickness_distribution["min"] == hair_report.minimum_ink_thickness
    assert hair_report.hole_count_before == 0

    bold = _bold_disk()
    bold_fg = bold[:, :, 3] > 0
    bold_report = assess_component_survival(bold_fg)
    assert bold_report.survived_at_16 is True
    assert bold_report.survived[16] is True
    assert bold_report.survived[24] is True
    assert bold_report.survived[32] is True
    assert bold_report.minimum_ink_thickness is not None
    assert bold_report.minimum_ink_thickness > 10.0
    assert bold_report.thickness_distribution is not None
    assert (
        bold_report.thickness_distribution["min"]
        <= bold_report.thickness_distribution["max"]
    )

    hair_measure = measure_optical(hair, artifact_sha256=_ZERO_SHA)
    survival = next(m for m in hair_measure.measurements if m.name == "small-size-survival")
    assert survival.value == 0.0
    assert survival.detail["survived"] is False
    assert "thicknessDistribution" in survival.detail
    assert survival.detail["holeCountBefore"] == 0

    bold_measure = measure_optical(bold, artifact_sha256=_ZERO_SHA)
    survival_bold = next(
        m for m in bold_measure.measurements if m.name == "small-size-survival"
    )
    assert survival_bold.value == 1.0
    assert survival_bold.detail["survived"] is True


def test_thick_ring_with_vanished_inner_mark_fails() -> None:
    """A remaining ring is not survival when the inner mark is gone at 16px."""
    image = _ring_with_inner_mark()
    foreground = image[:, :, 3] > 0
    report = assess_component_survival(foreground)

    assert report.component_count_before == 2
    assert report.hole_count_before == 1
    assert report.survived[16] is False
    assert report.survived_at_16 is False

    detail_16 = report.detail_by_size[16]
    assert detail_16["componentCountAfter"] < report.component_count_before
    assert detail_16["allComponentsSurvived"] is False
    assert any(not component["survived"] for component in detail_16["components"])
    assert detail_16["holeCountBefore"] == 1
    assert "holeCountAfter" in detail_16

    # Native minimum thickness must reflect the thin mark, not the thick ring.
    assert report.minimum_ink_thickness is not None
    assert report.thickness_distribution is not None
    assert report.minimum_ink_thickness == report.thickness_distribution["min"]
    assert report.minimum_ink_thickness < report.thickness_distribution["max"]

    measured = measure_optical(image, artifact_sha256=_ZERO_SHA)
    survival = next(m for m in measured.measurements if m.name == "small-size-survival")
    assert survival.value == 0.0
    assert survival.detail["survived"] is False
    assert survival.detail["componentCountBefore"] == 2
    assert survival.detail["holeCountBefore"] == 1
    assert survival.detail["sizes"]["16"]["allComponentsSurvived"] is False
