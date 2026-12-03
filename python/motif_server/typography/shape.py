"""Optional HarfBuzz shaping via uharfbuzz; advances fallback without inventing HB output."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from fontTools.ttLib import TTFont

from motif_server.typography.registry import RegisteredFont

try:
    import uharfbuzz as hb  # type: ignore[import-not-found]
except ImportError:  # pragma: no cover - optional dependency
    hb = None


@dataclass(frozen=True)
class ShapedGlyph:
    """One shaped (or advance-placed) glyph slot."""

    glyph_id: int
    cluster: int
    x_advance: float
    y_advance: float
    x_offset: float
    y_offset: float
    char: str


@dataclass(frozen=True)
class ShapeResult:
    """Result of ``shape_text``.

    When ``uharfbuzz`` is missing, ``ok`` is False, ``code`` is
    ``shaping_unavailable``, and ``glyphs`` still carry fontTools advances for
    diagnostics / semantic honesty. HarfBuzz output is never invented; outline
    export must refuse this fallback rather than place from those advances.
    """

    ok: bool
    code: str | None
    glyphs: tuple[ShapedGlyph, ...]
    engine: str


def harfbuzz_available() -> bool:
    return hb is not None


def shape_text(font: RegisteredFont, text: str) -> ShapeResult:
    """Shape ``text`` with uharfbuzz when installed; otherwise return advances only."""
    if hb is None:
        glyphs = _advance_glyphs(font, text)
        return ShapeResult(
            ok=False,
            code="shaping_unavailable",
            glyphs=glyphs,
            engine="fonttools-advances",
        )

    blob = hb.Blob.from_file_path(str(font.path))
    face = hb.Face(blob)
    hb_font = hb.Font(face)
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hb_font, buf)
    infos = buf.glyph_infos
    positions = buf.glyph_positions
    shaped: list[ShapedGlyph] = []
    for info, pos in zip(infos, positions, strict=True):
        cluster = int(info.cluster)
        char = text[cluster] if 0 <= cluster < len(text) else ""
        shaped.append(
            ShapedGlyph(
                glyph_id=int(info.codepoint),
                cluster=cluster,
                x_advance=float(pos.x_advance),
                y_advance=float(pos.y_advance),
                x_offset=float(pos.x_offset),
                y_offset=float(pos.y_offset),
                char=char,
            )
        )
    return ShapeResult(ok=True, code=None, glyphs=tuple(shaped), engine="uharfbuzz")


def _advance_glyphs(font: RegisteredFont, text: str) -> tuple[ShapedGlyph, ...]:
    tt = TTFont(font.path)
    try:
        glyph_set = tt.getGlyphSet()
        cmap = tt.getBestCmap() or {}
        glyph_order = tt.getGlyphOrder()
        name_to_id = {name: index for index, name in enumerate(glyph_order)}
        out: list[ShapedGlyph] = []
        for index, char in enumerate(text):
            name = cmap.get(ord(char), ".notdef")
            if name not in glyph_set:
                name = ".notdef"
            width = float(glyph_set[name].width)
            out.append(
                ShapedGlyph(
                    glyph_id=int(name_to_id.get(name, 0)),
                    cluster=index,
                    x_advance=width,
                    y_advance=0.0,
                    x_offset=0.0,
                    y_offset=0.0,
                    char=char,
                )
            )
        return tuple(out)
    finally:
        tt.close()


def shaping_probe() -> dict[str, Any]:
    """Small status dict for doctor / diagnostics."""
    return {
        "fonttools": True,
        "uharfbuzz": harfbuzz_available(),
        "shaping": "available" if harfbuzz_available() else "unavailable",
    }
