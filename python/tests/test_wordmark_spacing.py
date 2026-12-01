"""Pair offsets, contour gaps, variable axes, and lockup alignment."""

from __future__ import annotations

from pathlib import Path

import pytest
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from motif_server.contracts.models import WordmarkAxisSample, WordmarkPairOffset
from motif_server.typography import (
    FIXTURE_LICENSE_ID,
    Box,
    TypographyError,
    align_lockup,
    apply_pair_offset,
    build_wordmark_spacing,
    measure_contour_gaps,
    measure_ink_bounds,
    outline_text,
    register_font,
    sample_variable_axes,
    wordmark_lockup_box,
    write_motif_fixture_font,
)
from motif_server.typography.fixture import FIXTURE_CAP_HEIGHT, FIXTURE_UNITS_PER_EM


def _register_fixture(tmp_path: Path):
    font_path = write_motif_fixture_font(tmp_path / "motif-fixture.otf")
    return register_font(
        font_path,
        family="MotifFixture",
        license_id=FIXTURE_LICENSE_ID,
        license_text="original test font generated for Motif",
    )


def _write_variable_fixture(destination: Path) -> Path:
    """Minimal TTF with an ``fvar`` wght axis (no invented samples without fvar)."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder([".notdef", "A"])
    fb.setupCharacterMap({ord("A"): "A"})

    def _box_glyph():
        pen = TTGlyphPen(None)
        pen.moveTo((100, 0))
        pen.lineTo((100, 700))
        pen.lineTo((500, 700))
        pen.lineTo((500, 0))
        pen.closePath()
        return pen.glyph()

    glyphs = {".notdef": _box_glyph(), "A": _box_glyph()}
    fb.setupGlyf(glyphs)
    metrics = {name: (600, 100) for name in glyphs}
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=800, descent=-200)
    fb.setupHead(unitsPerEm=1000)
    fb.setupNameTable(
        {
            "familyName": "MotifVarFixture",
            "styleName": "Regular",
            "uniqueFontIdentifier": "MotifVarFixture",
            "fullName": "MotifVarFixture Regular",
            "psName": "MotifVarFixture-Regular",
            "version": "Version 0.001",
        }
    )
    fb.setupOS2()
    fb.setupPost()
    fb.setupFvar(
        [("wght", 100.0, 400.0, 900.0, "Weight")],
        [{"location": {"wght": 400.0}, "stylename": "Regular"}],
    )
    fb.save(str(destination))
    return destination


def test_apply_pair_offset_moves_only_target_glyph(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    glyphs = outline_text(font, "AB")
    assert len(glyphs) == 2
    original = [g.x_offset for g in glyphs]

    moved = apply_pair_offset(glyphs, 1, -12.0)

    assert moved[0].x_offset == pytest.approx(original[0])
    assert moved[1].x_offset == pytest.approx(original[1] - 12.0)
    assert moved[0].path_data == glyphs[0].path_data
    assert moved[1].path_data == glyphs[1].path_data
    # Source tuple is unchanged.
    assert [g.x_offset for g in glyphs] == original


def test_apply_pair_offset_rejects_out_of_range(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    glyphs = outline_text(font, "A")
    with pytest.raises(TypographyError) as excinfo:
        apply_pair_offset(glyphs, 1, 4.0)
    assert excinfo.value.code == "invalid_request"


def test_contour_gaps_between_adjacent_ink_bounds(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    glyphs = outline_text(font, "AB")
    gaps = measure_contour_gaps(font, glyphs)
    assert len(gaps) == 1
    # Fixture A ink x≈80..520 at offset 0; B ink x≈60..540 at offset 600.
    assert gaps[0] == pytest.approx(140.0)

    shifted = apply_pair_offset(glyphs, 1, 20.0)
    shifted_gaps = measure_contour_gaps(font, shifted)
    assert shifted_gaps[0] == pytest.approx(160.0)


def test_contour_gaps_empty_or_single_glyph(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    assert measure_contour_gaps(font, outline_text(font, "")) == ()
    assert measure_contour_gaps(font, outline_text(font, "A")) == ()


def test_sample_variable_axes_empty_without_fvar(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    assert sample_variable_axes(font) == []
    # Declared registration axes must not invent fvar samples.
    declared = register_font(
        font.path,
        family="MotifFixture",
        license_id=FIXTURE_LICENSE_ID,
        license_text="original test font generated for Motif",
        axes={"wght": 400.0},
    )
    assert declared.axes == (("wght", 400.0),)
    assert sample_variable_axes(declared) == []


def test_sample_variable_axes_from_fvar(tmp_path: Path) -> None:
    path = _write_variable_fixture(tmp_path / "motif-var.ttf")
    font = register_font(
        path,
        family="MotifVarFixture",
        license_id=FIXTURE_LICENSE_ID,
        license_text="original test font generated for Motif",
    )
    samples = sample_variable_axes(font)
    assert samples == [WordmarkAxisSample(axis="wght", value=400.0)]


def test_lockup_uses_cap_height_and_ink_width(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    glyphs = outline_text(font, "AB")
    font_size = 100.0
    word = wordmark_lockup_box(font, glyphs, font_size=font_size)

    scale = font_size / float(FIXTURE_UNITS_PER_EM)
    ink = measure_ink_bounds(font, glyphs)
    assert ink is not None
    assert word.height == pytest.approx(float(FIXTURE_CAP_HEIGHT) * scale)
    assert word.height != pytest.approx(font_size)  # not full em square
    assert word.width == pytest.approx(ink.width * scale)

    mark = Box(0.0, 0.0, 40.0, 40.0)
    layout = align_lockup(
        font,
        mark,
        glyphs,
        font_size=font_size,
        alignment="center",
        gap=8.0,
        arrangement="horizontal",
    )
    assert layout.vertical_policy == "cap-height"
    assert layout.wordmark.height == pytest.approx(word.height)
    assert layout.gap == 8.0


def test_build_wordmark_spacing_adopted_fields(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    spacing = build_wordmark_spacing(
        font_id="fixture",
        text="AB",
        pair_offsets=[WordmarkPairOffset(left="A", right="B", offset=-12.0)],
        sidebearings={"A": 4.0, "B": -2.0},
        weight_offset=1.5,
        font=font,
    )
    assert spacing.schemaVersion == 1
    assert spacing.fontId == "fixture"
    assert spacing.text == "AB"
    assert spacing.pairOffsets[0].offset == pytest.approx(-12.0)
    assert spacing.sidebearings == {"A": 4.0, "B": -2.0}
    assert spacing.weightOffset == pytest.approx(1.5)
    assert spacing.axisSamples == []

    var_path = _write_variable_fixture(tmp_path / "motif-var.ttf")
    var_font = register_font(
        var_path,
        family="MotifVarFixture",
        license_id=FIXTURE_LICENSE_ID,
        license_text="original test font generated for Motif",
    )
    with_axes = build_wordmark_spacing(
        font_id="var",
        text="A",
        weight_offset=0.0,
        font=var_font,
    )
    assert with_axes.axisSamples == [WordmarkAxisSample(axis="wght", value=400.0)]
