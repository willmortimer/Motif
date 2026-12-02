"""Advisory optical measurements from synthetic RGBA rasters."""

from __future__ import annotations

import numpy as np

from motif_server.optical import measure_optical

_ZERO_SHA = "0" * 64


def _centered_disk(size: int = 128, radius: int = 40) -> np.ndarray:
    """Opaque centered disk on a transparent square canvas (RGBA)."""
    image = np.zeros((size, size, 4), dtype=np.uint8)
    yy, xx = np.ogrid[:size, :size]
    center = (size - 1) / 2.0
    mask = (xx - center) ** 2 + (yy - center) ** 2 <= radius**2
    image[mask] = (0, 0, 0, 255)
    return image


def _left_heavy_block(size: int = 128) -> np.ndarray:
    """Opaque block biased to the left half of a transparent canvas (RGBA)."""
    image = np.zeros((size, size, 4), dtype=np.uint8)
    # Tall block entirely in the left half.
    image[24:104, 8:48] = (0, 0, 0, 255)
    return image


def _by_name(report, name: str):
    matches = [m for m in report.measurements if m.name == name]
    assert len(matches) == 1, f"expected one measurement named {name}"
    return matches[0]


def test_centered_disk_ink_centroid_near_center() -> None:
    image = _centered_disk()
    report = measure_optical(image, artifact_sha256=_ZERO_SHA)

    assert report.schemaVersion == 1
    assert report.artifactSha256 == _ZERO_SHA
    names = [m.name for m in report.measurements]
    assert names == [
        "ink-centroid",
        "mass-quadrants",
        "stroke-weight",
        "gap-width",
        "overshoot",
        "small-size-survival",
    ]

    centroid = _by_name(report, "ink-centroid")
    assert centroid.certainty in {"raster", "inferred"}
    assert centroid.certainty != "exact"
    assert abs(centroid.detail["x"] - 0.5) < 0.02
    assert abs(centroid.detail["y"] - 0.5) < 0.02
    assert centroid.value is not None
    assert centroid.value < 0.02

    quadrants = _by_name(report, "mass-quadrants")
    assert quadrants.detail["topLeft"] > 0
    assert quadrants.detail["topRight"] > 0
    assert quadrants.detail["bottomLeft"] > 0
    assert quadrants.detail["bottomRight"] > 0
    # Balanced left/right for a centered disk.
    assert abs((quadrants.value or 0.5) - 0.5) < 0.05

    stroke = _by_name(report, "stroke-weight")
    assert stroke.value is not None and stroke.value > 0
    assert stroke.detail["max"] > stroke.detail["median"]

    gap = _by_name(report, "gap-width")
    assert gap.value is None
    assert gap.detail["componentCount"] == 1

    overshoot = _by_name(report, "overshoot")
    assert overshoot.value is not None and overshoot.value > 0
    assert overshoot.detail["circleLike"] is True

    survival = _by_name(report, "small-size-survival")
    assert survival.value == 1.0
    assert survival.detail["survived"] is True


def test_left_heavy_block_shifts_centroid() -> None:
    image = _left_heavy_block()
    report = measure_optical(image, artifact_sha256=_ZERO_SHA)

    centroid = _by_name(report, "ink-centroid")
    assert centroid.detail["x"] < 0.35
    assert abs(centroid.detail["y"] - 0.5) < 0.08
    assert centroid.value is not None and centroid.value > 0.1

    quadrants = _by_name(report, "mass-quadrants")
    left = quadrants.detail["topLeft"] + quadrants.detail["bottomLeft"]
    right = quadrants.detail["topRight"] + quadrants.detail["bottomRight"]
    assert left > right
    assert quadrants.value is not None and quadrants.value > 0.75

    overshoot = _by_name(report, "overshoot")
    assert overshoot.value is None
    assert overshoot.detail.get("circleLike") is False

    survival = _by_name(report, "small-size-survival")
    assert survival.value == 1.0


def test_two_components_report_gap_width() -> None:
    image = np.zeros((64, 64, 4), dtype=np.uint8)
    image[16:48, 4:20] = (0, 0, 0, 255)
    image[16:48, 44:60] = (0, 0, 0, 255)

    report = measure_optical(image, artifact_sha256=_ZERO_SHA)
    gap = _by_name(report, "gap-width")
    assert gap.detail["componentCount"] == 2
    assert gap.value is not None
    # Blocks end at x=19 and start at x=44 → center-to-center gap ≈ 25.
    assert 20.0 <= gap.value <= 30.0


def test_analysis_modes_luminance_and_named_component() -> None:
    # Opaque red disk on transparent canvas; luminance vs white still sees ink.
    image = _centered_disk()
    image[image[:, :, 3] > 0, 0] = 220
    image[image[:, :, 3] > 0, 1] = 20
    image[image[:, :, 3] > 0, 2] = 20

    alpha_report = measure_optical(
        image,
        artifact_sha256=_ZERO_SHA,
        analysis_mode="alpha",
    )
    assert _by_name(alpha_report, "ink-centroid").value is not None

    lum_report = measure_optical(
        image,
        artifact_sha256=_ZERO_SHA,
        analysis_mode="luminance",
        background="#ffffff",
    )
    centroid = _by_name(lum_report, "ink-centroid")
    assert centroid.detail.get("analysisMode") == "luminance"
    assert abs(centroid.detail["x"] - 0.5) < 0.05

    two = np.zeros((64, 64, 4), dtype=np.uint8)
    two[16:48, 4:20] = (0, 0, 0, 255)
    two[16:48, 44:60] = (0, 0, 0, 255)
    named = measure_optical(
        two,
        artifact_sha256=_ZERO_SHA,
        analysis_mode="named-component",
    )
    gap = _by_name(named, "gap-width")
    assert gap.detail["componentCount"] == 2
    assert gap.detail["namedComponents"] == ["component-1", "component-2"]
    assert _by_name(named, "ink-centroid").detail.get("componentCount") == 2
