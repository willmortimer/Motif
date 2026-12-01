"""Outline glyphs to SVG path data with fontTools."""

from __future__ import annotations

from dataclasses import dataclass

from fontTools.misc.transform import Transform
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

from motif_server.typography.errors import TypographyError
from motif_server.typography.registry import RegisteredFont


@dataclass(frozen=True)
class OutlinedGlyph:
    """One outlined glyph placed at a horizontal advance origin."""

    char: str
    glyph_name: str
    path_data: str
    advance: float
    x_offset: float


def outline_glyph(font: RegisteredFont, char: str) -> str:
    """Return SVG path ``d`` for a single character in font units (Y flipped for SVG)."""
    if len(char) != 1:
        raise TypographyError("outline_glyph expects a single character", "invalid_request")
    glyphs = outline_text(font, char)
    if not glyphs or not glyphs[0].path_data:
        raise TypographyError(f"no outline for character {char!r}", "glyph_not_found")
    return glyphs[0].path_data


def outline_text(font: RegisteredFont, text: str) -> tuple[OutlinedGlyph, ...]:
    """Outline ``text`` using fontTools glyph advances (no HarfBuzz required)."""
    tt = TTFont(font.path)
    try:
        glyph_set = tt.getGlyphSet()
        cmap = tt.getBestCmap() or {}
        advances: list[OutlinedGlyph] = []
        pen_x = 0.0
        # Flip Y so font-unit outlines sit in SVG coordinates (y down).
        flip = Transform(1, 0, 0, -1, 0, 0)
        for char in text:
            code = ord(char)
            name = cmap.get(code)
            if name is None or name not in glyph_set:
                name = ".notdef"
            svg_pen = SVGPathPen(glyph_set)
            tpen = TransformPen(svg_pen, flip)
            glyph_set[name].draw(tpen)
            path_data = svg_pen.getCommands()
            width = float(glyph_set[name].width)
            advances.append(
                OutlinedGlyph(
                    char=char,
                    glyph_name=name,
                    path_data=path_data,
                    advance=width,
                    x_offset=pen_x,
                )
            )
            pen_x += width
        return tuple(advances)
    finally:
        tt.close()
