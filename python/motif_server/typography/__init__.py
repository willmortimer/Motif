"""Font registration, outlining, shaping, wordmark export, and lockups.

Public surface:

- ``register_font`` — declare a local font with license metadata and axes
- ``outline_glyph`` / ``outline_text`` — fontTools SVG path data
- ``shape_text`` — uharfbuzz when available; otherwise ``shaping_unavailable``
- ``export_wordmark`` — outlined or semantic SVG with license on the artifact
- ``compose_lockup`` / ``wordmark_cap_height_box`` — mark + wordmark alignment
- ``apply_pair_offset`` / ``measure_contour_gaps`` / ``sample_variable_axes`` /
  ``align_lockup`` / ``build_wordmark_spacing`` — pair spacing and lockup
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
from motif_server.typography.spacing import (
    align_lockup,
    apply_pair_offset,
    build_wordmark_spacing,
    measure_contour_gaps,
    measure_ink_bounds,
    sample_variable_axes,
    wordmark_lockup_box,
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
    "align_lockup",
    "apply_pair_offset",
    "build_wordmark_spacing",
    "compose_lockup",
    "export_wordmark",
    "harfbuzz_available",
    "measure_contour_gaps",
    "measure_ink_bounds",
    "outline_glyph",
    "outline_text",
    "register_font",
    "sample_variable_axes",
    "shape_text",
    "shaping_probe",
    "wordmark_cap_height_box",
    "wordmark_lockup_box",
    "write_motif_fixture_font",
]
