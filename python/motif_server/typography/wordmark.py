"""Export wordmarks as outlined SVG or semantic SVG text with license metadata."""

from __future__ import annotations

import html
from dataclasses import dataclass
from pathlib import Path
from typing import Literal
from xml.sax.saxutils import quoteattr

from motif_server.persistence.artifacts import PublishedObject, publish_object
from motif_server.typography.errors import TypographyError
from motif_server.typography.outline import outline_shaped, outline_text
from motif_server.typography.registry import RegisteredFont
from motif_server.typography.shape import ShapeResult, shape_text

WordmarkMode = Literal["outline", "semantic"]


@dataclass(frozen=True)
class WordmarkExport:
    """Exported wordmark SVG plus font license recorded on the artifact."""

    mode: WordmarkMode
    text: str
    svg: str
    font_family: str
    license_id: str
    license_text: str
    font_sha256: str
    shaping_code: str | None
    artifact_sha256: str | None
    published: PublishedObject | None


def export_wordmark(
    font: RegisteredFont,
    text: str,
    *,
    mode: WordmarkMode = "semantic",
    font_size: float = 72.0,
    fill: str = "#000000",
    project_root: Path | None = None,
) -> WordmarkExport:
    """Export ``text`` as outlined paths or semantic ``<text>``.

    Outlined mode contains ``<path>`` elements and no live ``<text>``. Glyph
    placement comes from the HarfBuzz shaped sequence; if shaping is
    unavailable, raises ``TypographyError(code="shaping_unavailable")`` and
    does not publish an advance-placed SVG.

    Semantic mode keeps the characters and records ``font-family``. Its
    ``shaping_code`` mirrors ``shape_text`` honestly (including
    ``shaping_unavailable`` when uharfbuzz is missing).

    License id/text and font sha256 are always present on the result. When
    ``project_root`` is set, SVG bytes are published via ``publish_object``.
    """
    if mode not in ("outline", "semantic"):
        raise TypographyError("mode must be 'outline' or 'semantic'", "invalid_request")
    if not text:
        raise TypographyError("wordmark text is required", "invalid_request")

    shape = shape_text(font, text)
    # Honest shaping status — never claim fontTools advances as shaped kerning.
    shaping_code = shape.code

    if mode == "semantic":
        svg = _semantic_svg(font, text, font_size=font_size, fill=fill)
    else:
        if not shape.ok or shape.code == "shaping_unavailable":
            raise TypographyError(
                "HarfBuzz shaping is required for outline wordmark export",
                "shaping_unavailable",
            )
        svg = _outlined_svg(font, text, shape, font_size=font_size, fill=fill)

    published: PublishedObject | None = None
    artifact_sha256: str | None = None
    if project_root is not None:
        published = publish_object(project_root, svg.encode("utf-8"))
        artifact_sha256 = published.sha256

    return WordmarkExport(
        mode=mode,
        text=text,
        svg=svg,
        font_family=font.family,
        license_id=font.license_id,
        license_text=font.license_text,
        font_sha256=font.sha256,
        shaping_code=shaping_code,
        artifact_sha256=artifact_sha256,
        published=published,
    )


def _semantic_svg(
    font: RegisteredFont,
    text: str,
    *,
    font_size: float,
    fill: str,
) -> str:
    scale = font_size / float(font.units_per_em)
    width = _estimate_advance_width(font, text) * scale
    height = font_size * 1.25
    baseline = font_size
    escaped = html.escape(text)
    family = html.escape(font.family, quote=True)
    fill_q = html.escape(fill, quote=True)
    license_id = html.escape(font.license_id, quote=True)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{_fmt(width)}" '
        f'height="{_fmt(height)}" viewBox="0 0 {_fmt(width)} {_fmt(height)}" '
        f'data-motif-font-license={quoteattr(font.license_id)} '
        f'data-motif-font-family={quoteattr(font.family)}>\n'
        f'  <title>{escaped}</title>\n'
        f'  <text x="0" y="{_fmt(baseline)}" font-family="{family}" '
        f'font-size="{_fmt(font_size)}" fill="{fill_q}" '
        f'data-motif-font-license="{license_id}">{escaped}</text>\n'
        f"</svg>\n"
    )


def _outlined_svg(
    font: RegisteredFont,
    text: str,
    shape: ShapeResult,
    *,
    font_size: float,
    fill: str,
) -> str:
    glyphs = outline_shaped(font, shape.glyphs)
    scale = font_size / float(font.units_per_em)
    # Place baseline so ascenders fit in the viewBox.
    baseline = float(font.ascender) * scale
    # Width from shaped x-advances (final pen), not a fresh cmap walk.
    total_advance = sum(g.advance for g in glyphs) * scale
    height = (font.ascender - font.descender) * scale
    fill_q = html.escape(fill, quote=True)
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{_fmt(total_advance)}" '
        f'height="{_fmt(height)}" viewBox="0 0 {_fmt(total_advance)} {_fmt(height)}" '
        f'data-motif-font-license={quoteattr(font.license_id)} '
        f'data-motif-font-family={quoteattr(font.family)}>',
        f"  <title>{html.escape(text)}</title>",
    ]
    for glyph in glyphs:
        if not glyph.path_data:
            continue
        # Translate into place from shaped pen + offset; scale font → user units.
        # Path data is already Y-flipped; positive font y_offset moves up (SVG −y).
        x = glyph.x_offset * scale
        y = baseline - glyph.y_offset * scale
        transform = f"translate({_fmt(x)} {_fmt(y)}) scale({_fmt(scale)})"
        parts.append(
            f'  <path transform="{transform}" d="{glyph.path_data}" fill="{fill_q}"/>'
        )
    parts.append("</svg>")
    parts.append("")
    svg = "\n".join(parts)
    if "<text" in svg.lower():
        raise TypographyError("outlined export must not contain live text", "internal_error")
    return svg


def _estimate_advance_width(font: RegisteredFont, text: str) -> float:
    glyphs = outline_text(font, text)
    return float(sum(g.advance for g in glyphs))


def _fmt(value: float) -> str:
    if abs(value - round(value)) < 1e-9:
        return str(int(round(value)))
    return f"{value:.4f}".rstrip("0").rstrip(".")
