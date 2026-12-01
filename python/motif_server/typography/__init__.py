"""Font registration, outlining, shaping, wordmark export, and lockups.

Public surface:

- ``register_font`` — declare a local font with license metadata and axes
- ``outline_glyph`` / ``outline_text`` — fontTools SVG path data
- ``shape_text`` — uharfbuzz when available; otherwise ``shaping_unavailable``
- ``export_wordmark`` — outlined or semantic SVG with license on the artifact
- ``compose_lockup`` / ``wordmark_cap_height_box`` — mark + wordmark alignment
- ``write_motif_fixture_font`` — original cubic test font for fixtures/tests
"""

from __future__ import annotations

from motif_server.typography.errors import TypographyError
from motif_server.typography.fixture import (
    FIXTURE_FAMILY,
    FIXTURE_LICENSE_ID,
    FIXTURE_LICENSE_TEXT,
    write_motif_fixture_font,
)
from motif_server.typography.lockup import (
    Box,
    LockupAlignment,
    LockupArrangement,
    LockupLayout,
    compose_lockup,
    wordmark_cap_height_box,
)
from motif_server.typography.outline import OutlinedGlyph, outline_glyph, outline_text
from motif_server.typography.registry import RegisteredFont, register_font
from motif_server.typography.shape import (
    ShapeResult,
    ShapedGlyph,
    harfbuzz_available,
    shape_text,
    shaping_probe,
)
from motif_server.typography.wordmark import WordmarkExport, WordmarkMode, export_wordmark

__all__ = [
    "Box",
    "FIXTURE_FAMILY",
    "FIXTURE_LICENSE_ID",
    "FIXTURE_LICENSE_TEXT",
    "LockupAlignment",
    "LockupArrangement",
    "LockupLayout",
    "OutlinedGlyph",
    "RegisteredFont",
    "ShapeResult",
    "ShapedGlyph",
    "TypographyError",
    "WordmarkExport",
    "WordmarkMode",
    "compose_lockup",
    "export_wordmark",
    "harfbuzz_available",
    "outline_glyph",
    "outline_text",
    "register_font",
    "shape_text",
    "shaping_probe",
    "wordmark_cap_height_box",
    "write_motif_fixture_font",
]
