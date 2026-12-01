"""Generate a tiny original Motif test font (no third-party vendor).

License id: ``motif-fixture``
License text: ``original test font generated for Motif``
"""

from __future__ import annotations

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.t2CharStringPen import T2CharStringPen

FIXTURE_FAMILY = "MotifFixture"
FIXTURE_LICENSE_ID = "motif-fixture"
FIXTURE_LICENSE_TEXT = "original test font generated for Motif"
FIXTURE_UNITS_PER_EM = 1000
FIXTURE_ASCENDER = 800
FIXTURE_DESCENDER = -200
FIXTURE_CAP_HEIGHT = 700
FIXTURE_GLYPH_ADVANCE = 600


def _cubic_block_charstring(*, width: int = FIXTURE_GLYPH_ADVANCE):
    """One closed cubic outline: a rounded block suitable for outlining tests."""
    pen = T2CharStringPen(width, None)
    # Cap-height block with cubic corners (original geometry, not a copy).
    pen.moveTo((80, 0))
    pen.curveTo((80, 40), (120, 80), (160, 80))
    pen.lineTo((440, 80))
    pen.curveTo((480, 80), (520, 40), (520, 0))
    pen.lineTo((520, FIXTURE_CAP_HEIGHT - 80))
    pen.curveTo(
        (520, FIXTURE_CAP_HEIGHT - 40),
        (480, FIXTURE_CAP_HEIGHT),
        (440, FIXTURE_CAP_HEIGHT),
    )
    pen.lineTo((160, FIXTURE_CAP_HEIGHT))
    pen.curveTo(
        (120, FIXTURE_CAP_HEIGHT),
        (80, FIXTURE_CAP_HEIGHT - 40),
        (80, FIXTURE_CAP_HEIGHT - 80),
    )
    pen.closePath()
    return pen.getCharString()


def _cubic_bar_charstring(*, width: int = FIXTURE_GLYPH_ADVANCE):
    """Second cubic glyph: a horizontal bar for two-glyph lockup tests."""
    pen = T2CharStringPen(width, None)
    y0 = 280
    y1 = 420
    pen.moveTo((60, y0))
    pen.curveTo((60, y0 + 20), (80, y1), (100, y1))
    pen.lineTo((500, y1))
    pen.curveTo((520, y1), (540, y0 + 20), (540, y0))
    pen.curveTo((540, y0 - 20), (520, y0 - 40), (500, y0 - 40))
    pen.lineTo((100, y0 - 40))
    pen.curveTo((80, y0 - 40), (60, y0 - 20), (60, y0))
    pen.closePath()
    return pen.getCharString()


def write_motif_fixture_font(destination: str | Path) -> Path:
    """Write an original CFF (cubic) test font to ``destination`` and return the path.

    Glyphs: ``.notdef``, ``A`` (block), ``B`` (bar). Intended for tmp_path in tests;
    do not vendor a third-party font.
    """
    path = Path(destination)
    path.parent.mkdir(parents=True, exist_ok=True)

    ps_name = "MotifFixture-Regular"
    fb = FontBuilder(FIXTURE_UNITS_PER_EM, isTTF=False)
    fb.setupGlyphOrder([".notdef", "A", "B"])
    fb.setupCharacterMap({ord("A"): "A", ord("B"): "B"})

    # Minimal .notdef box so CFF metrics/bounds stay well-defined.
    notdef_pen = T2CharStringPen(FIXTURE_GLYPH_ADVANCE, None)
    notdef_pen.moveTo((50, 0))
    notdef_pen.lineTo((50, 500))
    notdef_pen.lineTo((450, 500))
    notdef_pen.lineTo((450, 0))
    notdef_pen.closePath()
    charstrings = {
        ".notdef": notdef_pen.getCharString(),
        "A": _cubic_block_charstring(),
        "B": _cubic_bar_charstring(),
    }
    # Positional API: psName, fontInfo, charStringsDict, privateDict
    fb.setupCFF(ps_name, {"FullName": ps_name}, charstrings, {})

    metrics: dict[str, tuple[int, int]] = {}
    for name, cs in charstrings.items():
        bounds = cs.calcBounds(None)
        lsb = int(bounds[0]) if bounds is not None else 0
        metrics[name] = (FIXTURE_GLYPH_ADVANCE, lsb)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=FIXTURE_ASCENDER, descent=FIXTURE_DESCENDER)
    fb.setupHead(unitsPerEm=FIXTURE_UNITS_PER_EM)
    fb.setupNameTable(
        {
            "familyName": FIXTURE_FAMILY,
            "styleName": "Regular",
            "uniqueFontIdentifier": ps_name,
            "fullName": f"{FIXTURE_FAMILY} Regular",
            "psName": ps_name,
            "version": "Version 0.001",
            "copyright": FIXTURE_LICENSE_TEXT,
            "licenseDescription": FIXTURE_LICENSE_TEXT,
        }
    )
    fb.setupOS2(
        sTypoAscender=FIXTURE_ASCENDER,
        sTypoDescender=FIXTURE_DESCENDER,
        usWinAscent=FIXTURE_ASCENDER,
        usWinDescent=-FIXTURE_DESCENDER,
        sCapHeight=FIXTURE_CAP_HEIGHT,
    )
    fb.setupPost()
    fb.save(str(path))
    return path
