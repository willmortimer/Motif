"""Outline glyphs to SVG path data with fontTools."""

from __future__ import annotations

from dataclasses import dataclass

from fontTools.misc.transform import Transform
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

from motif_server.typography.errors import TypographyError
from motif_server.typography.registry import RegisteredFont
from motif_server.typography.shape import ShapedGlyph


@dataclass(frozen=True)
class OutlinedGlyph:
    """One outlined glyph placed at a shaped (or advance) origin.

    ``x_offset`` / ``y_offset`` are absolute placement origins in font units
    (pen position plus any shaped glyph offset). ``advance`` is the slot's
    x-advance used to step the pen for the next glyph.
    """

    char: str
    glyph_name: str
    path_data: str
    advance: float
    x_offset: float
    y_offset: float = 0.0


def outline_glyph(font: RegisteredFont, char: str) -> str:
    """Return SVG path ``d`` for a single character in font units (Y flipped for SVG)."""
    if len(char) != 1:
        raise TypographyError("outline_glyph expects a single character", "invalid_request")
    glyphs = outline_text(font, char)
    if not glyphs or not glyphs[0].path_data:
        raise TypographyError(f"no outline for character {char!r}", "glyph_not_found")
    return glyphs[0].path_data


def outline_text(font: RegisteredFont, text: str) -> tuple[OutlinedGlyph, ...]:
    """Outline ``text`` using fontTools glyph advances (no HarfBuzz required).

    Positioning here is advance-only. Outline wordmark export must use
    ``outline_shaped`` with a real HarfBuzz sequence instead.
    """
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
                    y_offset=0.0,
                )
            )
            pen_x += width
        return tuple(advances)
    finally:
        tt.close()


def outline_shaped(
    font: RegisteredFont,
    glyphs: tuple[ShapedGlyph, ...] | list[ShapedGlyph],
) -> tuple[OutlinedGlyph, ...]:
    """Outline glyphs by id and place them from a shaped sequence.

    fontTools draws each ``glyph_id`` only. Pen position comes from the
    sequence's x/y advance and x/y offset — never from cmap advances.
    """
    tt = TTFont(font.path)
    try:
        glyph_set = tt.getGlyphSet()
        glyph_order = tt.getGlyphOrder()
        out: list[OutlinedGlyph] = []
        pen_x = 0.0
        pen_y = 0.0
        # Flip Y so font-unit outlines sit in SVG coordinates (y down).
        flip = Transform(1, 0, 0, -1, 0, 0)
        for shaped in glyphs:
            gid = int(shaped.glyph_id)
            if 0 <= gid < len(glyph_order):
                name = glyph_order[gid]
            else:
                name = ".notdef"
            if name not in glyph_set:
                name = ".notdef"
            svg_pen = SVGPathPen(glyph_set)
            tpen = TransformPen(svg_pen, flip)
            glyph_set[name].draw(tpen)
            path_data = svg_pen.getCommands()
            place_x = pen_x + float(shaped.x_offset)
            place_y = pen_y + float(shaped.y_offset)
            out.append(
                OutlinedGlyph(
                    char=shaped.char,
                    glyph_name=name,
                    path_data=path_data,
                    advance=float(shaped.x_advance),
                    x_offset=place_x,
                    y_offset=place_y,
                )
            )
            pen_x += float(shaped.x_advance)
            pen_y += float(shaped.y_advance)
        return tuple(out)
    finally:
        tt.close()
