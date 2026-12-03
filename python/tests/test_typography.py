"""Typography registration, outlining, semantic export, and path validation."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from motif_server.typography import (
    FIXTURE_LICENSE_ID,
    TypographyError,
    compose_lockup,
    export_wordmark,
    harfbuzz_available,
    register_font,
    shape_text,
    write_motif_fixture_font,
    Box,
)
import motif_server.typography.shape as shape_mod


def _register_fixture(tmp_path: Path):
    font_path = write_motif_fixture_font(tmp_path / "motif-fixture.otf")
    return register_font(
        font_path,
        family="MotifFixture",
        license_id=FIXTURE_LICENSE_ID,
        license_text="original test font generated for Motif",
    )


def test_outlined_svg_has_path_and_no_text(tmp_path: Path) -> None:
    pytest.importorskip("uharfbuzz")
    font = _register_fixture(tmp_path)
    shaped = shape_text(font, "AB")
    assert shaped.ok is True
    assert shaped.code is None
    assert len(shaped.glyphs) == 2

    result = export_wordmark(font, "AB", mode="outline", font_size=48)
    assert "<path" in result.svg
    assert "<text" not in result.svg.lower()
    assert result.license_id == FIXTURE_LICENSE_ID
    assert result.shaping_code is None
    assert result.font_sha256 == font.sha256
    assert result.license_text == font.license_text

    # Fixture has no real kerning; second path x must match shaped advance, not a
    # separate cmap walk. Placement = first.x_advance + second.x_offset.
    scale = 48.0 / float(font.units_per_em)
    expected_x = (shaped.glyphs[0].x_advance + shaped.glyphs[1].x_offset) * scale
    translates = re.findall(r'translate\(([^ )]+)', result.svg)
    assert len(translates) >= 2
    assert float(translates[1]) == pytest.approx(expected_x)
    # Multi-glyph shaped advance drives SVG width.
    total_advance = sum(g.x_advance for g in shaped.glyphs) * scale
    if abs(total_advance - round(total_advance)) < 1e-9:
        width_str = str(int(round(total_advance)))
    else:
        width_str = f"{total_advance:.4f}".rstrip("0").rstrip(".")
    assert f'width="{width_str}"' in result.svg


def test_outline_export_unavailable_without_harfbuzz(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    font = _register_fixture(tmp_path)
    monkeypatch.setattr(shape_mod, "hb", None)
    with pytest.raises(TypographyError) as excinfo:
        export_wordmark(font, "AB", mode="outline", font_size=48)
    assert excinfo.value.code == "shaping_unavailable"

    # Semantic export still emits <text> with an honest shaping_code.
    semantic = export_wordmark(font, "AB", mode="semantic", font_size=48)
    assert "<text" in semantic.svg
    assert semantic.shaping_code == "shaping_unavailable"


def test_semantic_svg_keeps_characters_and_family(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    result = export_wordmark(font, "AB", mode="semantic", font_size=48)
    assert "AB" in result.svg
    assert "<text" in result.svg
    assert 'font-family="MotifFixture"' in result.svg
    assert result.license_id == FIXTURE_LICENSE_ID
    assert result.font_family == "MotifFixture"
    if harfbuzz_available():
        assert result.shaping_code is None
    else:
        assert result.shaping_code == "shaping_unavailable"


def test_license_id_on_result_and_published_artifact(tmp_path: Path) -> None:
    pytest.importorskip("uharfbuzz")
    font = _register_fixture(tmp_path)
    project = tmp_path / "project"
    project.mkdir()
    result = export_wordmark(
        font,
        "A",
        mode="outline",
        project_root=project,
    )
    assert result.license_id == FIXTURE_LICENSE_ID
    assert result.artifact_sha256 is not None
    assert result.published is not None
    assert result.published.sha256 == result.artifact_sha256
    assert result.published.absolute_path.is_file()
    assert result.published.relative_path.startswith("objects/sha256/")


def test_missing_font_returns_font_not_found(tmp_path: Path) -> None:
    missing = tmp_path / "does-not-exist.otf"
    with pytest.raises(TypographyError) as excinfo:
        register_font(
            missing,
            family="Missing",
            license_id="x",
            license_text="x",
        )
    assert excinfo.value.code == "font_not_found"


def test_url_font_path_rejected_before_pathlib() -> None:
    with pytest.raises(TypographyError) as excinfo:
        register_font(
            "https://example.com/fonts/Display.woff2",
            family="Remote",
            license_id="x",
            license_text="x",
        )
    assert excinfo.value.code == "invalid_request"
    assert "://" in "https://example.com/fonts/Display.woff2"


def test_shaping_unavailable_without_uharfbuzz(tmp_path: Path) -> None:
    font = _register_fixture(tmp_path)
    shaped = shape_text(font, "AB")
    # Without optional uharfbuzz, code is shaping_unavailable; advances still present.
    if shaped.code == "shaping_unavailable":
        assert shaped.ok is False
        assert len(shaped.glyphs) == 2
        assert all(g.x_advance > 0 for g in shaped.glyphs)
    else:
        assert shaped.ok is True
        assert shaped.code is None


def test_compose_lockup_left_center_right(tmp_path: Path) -> None:
    mark = Box(0, 0, 100, 80)
    word = Box(0, 0, 200, 40)
    left = compose_lockup(mark, word, alignment="left", arrangement="vertical", gap=8)
    center = compose_lockup(mark, word, alignment="center", arrangement="vertical", gap=8)
    right = compose_lockup(mark, word, alignment="right", arrangement="vertical", gap=8)
    assert left.wordmark.x == left.mark.x
    assert center.wordmark.cx == pytest.approx(center.mark.cx)
    assert right.wordmark.right == pytest.approx(right.mark.right)
    assert left.vertical_policy == "cap-height"
