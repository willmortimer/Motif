"""Wordmark pair spacing, contour gaps, axis samples, and lockup alignment.

Glyph edits are numeric sidebearings and a uniform weight offset — not outline
editing or a pen tool. Pair offsets adjust a single glyph's ``x_offset`` without
shifting the remaining slots.
"""

from __future__ import annotations

from dataclasses import replace

from fontTools.misc.transform import Transform
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

from motif_server.contracts.models import (
    WordmarkAxisSample,
    WordmarkPairOffset,
    WordmarkSpacing,
)
from motif_server.typography.errors import TypographyError
from motif_server.typography.lockup import (
    Box,
    LockupAlignment,
    LockupArrangement,
    LockupLayout,
    compose_lockup,
    wordmark_cap_height_box,
)
from motif_server.typography.outline import OutlinedGlyph
from motif_server.typography.registry import RegisteredFont


def apply_pair_offset(
    glyphs: tuple[OutlinedGlyph, ...],
    glyph_index: int,
    offset: float,
) -> tuple[OutlinedGlyph, ...]:
    """Add ``offset`` to one glyph's ``x_offset``; leave every other slot unchanged."""
    if glyph_index < 0 or glyph_index >= len(glyphs):
        raise TypographyError(
            f"glyph_index {glyph_index} out of range for {len(glyphs)} glyphs",
            "invalid_request",
        )
    target = glyphs[glyph_index]
    updated = replace(target, x_offset=float(target.x_offset) + float(offset))
    return tuple(
        updated if index == glyph_index else glyph for index, glyph in enumerate(glyphs)
    )


def measure_contour_gaps(
    font: RegisteredFont,
    glyphs: tuple[OutlinedGlyph, ...],
) -> tuple[float, ...]:
    """Return the x-distance between adjacent outlined glyph path bounds.

    Empty text and single-glyph runs yield no gaps. Each value is
    ``right_ink_min_x - left_ink_max_x`` in font units (positive when there is
    a clear gap; negative when ink overlaps along x).
    """
    if len(glyphs) < 2:
        return ()

    tt = TTFont(font.path)
    try:
        glyph_set = tt.getGlyphSet()
        # Match outline_text: Y flipped so SVG-space bounds stay consistent.
        flip = Transform(1, 0, 0, -1, 0, 0)
        abs_bounds: list[tuple[float, float, float, float] | None] = []
        for glyph in glyphs:
            local = _local_path_bounds(glyph_set, glyph.glyph_name, flip)
            if local is None:
                abs_bounds.append(None)
                continue
            x0, y0, x1, y1 = local
            abs_bounds.append(
                (
                    float(glyph.x_offset) + x0,
                    y0,
                    float(glyph.x_offset) + x1,
                    y1,
                )
            )

        gaps: list[float] = []
        for left, right in zip(abs_bounds, abs_bounds[1:], strict=False):
            if left is None or right is None:
                gaps.append(0.0)
                continue
            gaps.append(right[0] - left[2])
        return tuple(gaps)
    finally:
        tt.close()


def sample_variable_axes(font: RegisteredFont) -> list[WordmarkAxisSample]:
    """Return default axis samples from ``fvar`` only.

    Fonts without an ``fvar`` table yield an empty list. Axes are never invented.
    """
    tt = TTFont(font.path)
    try:
        if "fvar" not in tt:
            return []
        samples: list[WordmarkAxisSample] = []
        for axis in tt["fvar"].axes:
            samples.append(
                WordmarkAxisSample(
                    axis=str(axis.axisTag),
                    value=float(axis.defaultValue),
                )
            )
        samples.sort(key=lambda sample: sample.axis)
        return samples
    finally:
        tt.close()


def measure_ink_bounds(
    font: RegisteredFont,
    glyphs: tuple[OutlinedGlyph, ...],
) -> Box | None:
    """Union of outlined path bounds in font units, or ``None`` when there is no ink."""
    if not glyphs:
        return None

    tt = TTFont(font.path)
    try:
        glyph_set = tt.getGlyphSet()
        flip = Transform(1, 0, 0, -1, 0, 0)
        min_x = min_y = float("inf")
        max_x = max_y = float("-inf")
        found = False
        for glyph in glyphs:
            local = _local_path_bounds(glyph_set, glyph.glyph_name, flip)
            if local is None:
                continue
            x0, y0, x1, y1 = local
            ax0 = float(glyph.x_offset) + x0
            ax1 = float(glyph.x_offset) + x1
            min_x = min(min_x, ax0)
            max_x = max(max_x, ax1)
            min_y = min(min_y, y0)
            max_y = max(max_y, y1)
            found = True
        if not found:
            return None
        return Box(
            x=min_x,
            y=min_y,
            width=max_x - min_x,
            height=max_y - min_y,
        )
    finally:
        tt.close()


def wordmark_lockup_box(
    font: RegisteredFont,
    glyphs: tuple[OutlinedGlyph, ...],
    *,
    font_size: float,
    x: float = 0.0,
    y: float = 0.0,
) -> Box:
    """Wordmark box sized to cap height with width from outlined ink bounds.

    Cap height is preferred over the full em square whenever the registered font
    exposes a cap-height metric (``RegisteredFont.cap_height``).
    """
    scale = font_size / float(font.units_per_em)
    ink = measure_ink_bounds(font, glyphs)
    if ink is None:
        width = 0.0
    else:
        width = float(ink.width) * scale
    if font.cap_height:
        return wordmark_cap_height_box(
            font,
            font_size=font_size,
            width=width,
            x=x,
            y=y,
        )
    # Fallback only when cap height is unavailable: em-square band.
    return Box(x=x, y=y, width=width, height=font_size)


def align_lockup(
    font: RegisteredFont,
    mark: Box,
    glyphs: tuple[OutlinedGlyph, ...],
    *,
    font_size: float,
    alignment: LockupAlignment = "left",
    gap: float = 16.0,
    arrangement: LockupArrangement = "horizontal",
) -> LockupLayout:
    """Align a mark box to a cap-height / ink-bounds wordmark via ``compose_lockup``."""
    wordmark = wordmark_lockup_box(font, glyphs, font_size=font_size)
    return compose_lockup(
        mark,
        wordmark,
        alignment=alignment,
        gap=gap,
        arrangement=arrangement,
    )


def build_wordmark_spacing(
    *,
    font_id: str,
    text: str,
    pair_offsets: list[WordmarkPairOffset] | None = None,
    sidebearings: dict[str, float] | None = None,
    weight_offset: float = 0.0,
    axis_samples: list[WordmarkAxisSample] | None = None,
    font: RegisteredFont | None = None,
) -> WordmarkSpacing:
    """Build an adopted-style ``WordmarkSpacing`` value from explicit fields.

    When ``axis_samples`` is omitted and ``font`` is provided, samples are taken
    from the font's ``fvar`` table (empty when absent). Weight offset and
    sidebearings remain numeric metadata — they do not rewrite glyph outlines.
    """
    if axis_samples is None:
        samples = sample_variable_axes(font) if font is not None else []
    else:
        samples = list(axis_samples)

    return WordmarkSpacing(
        schemaVersion=1,
        fontId=font_id,
        text=text,
        pairOffsets=list(pair_offsets or []),
        sidebearings=dict(sidebearings or {}),
        weightOffset=float(weight_offset),
        axisSamples=samples,
    )


def _local_path_bounds(
    glyph_set: object,
    glyph_name: str,
    flip: Transform,
) -> tuple[float, float, float, float] | None:
    if glyph_name not in glyph_set:  # type: ignore[operator]
        return None
    pen = BoundsPen(glyph_set)
    tpen = TransformPen(pen, flip)
    glyph_set[glyph_name].draw(tpen)  # type: ignore[index]
    if pen.bounds is None:
        return None
    x0, y0, x1, y1 = pen.bounds
    return (float(x0), float(y0), float(x1), float(y1))
