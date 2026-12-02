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


def test_hairline_fails_at_16_bold_disk_passes() -> None:
    hair = _hairline_mask()
    hair_fg = hair[:, :, 3] > 0
    hair_report = assess_component_survival(hair_fg)
    assert SURVIVAL_SIZES == (16, 24, 32)
    assert hair_report.survived_at_16 is False
    assert hair_report.survived[16] is False
    assert hair_report.minimum_ink_thickness is not None
    assert hair_report.minimum_ink_thickness <= 2.0

    bold = _bold_disk()
    bold_fg = bold[:, :, 3] > 0
    bold_report = assess_component_survival(bold_fg)
    assert bold_report.survived_at_16 is True
    assert bold_report.survived[16] is True
    assert bold_report.survived[24] is True
    assert bold_report.survived[32] is True
    assert bold_report.minimum_ink_thickness is not None
    assert bold_report.minimum_ink_thickness > 10.0

    hair_measure = measure_optical(hair, artifact_sha256=_ZERO_SHA)
    survival = next(m for m in hair_measure.measurements if m.name == "small-size-survival")
    assert survival.value == 0.0
    assert survival.detail["survived"] is False

    bold_measure = measure_optical(bold, artifact_sha256=_ZERO_SHA)
    survival_bold = next(
        m for m in bold_measure.measurements if m.name == "small-size-survival"
    )
    assert survival_bold.value == 1.0
    assert survival_bold.detail["survived"] is True
