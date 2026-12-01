# Typography fixtures

No binary font is committed here. Tests and local checks generate an original Motif fixture font with fontTools at runtime.

## Generator

```python
from motif_server.typography import write_motif_fixture_font

path = write_motif_fixture_font("/tmp/motif-fixture.otf")
```

| Property | Value |
| --- | --- |
| Family | `MotifFixture` |
| License id | `motif-fixture` |
| License text | `original test font generated for Motif` |
| Format | CFF OpenType (cubic outlines) |
| Glyphs | `.notdef`, `A` (rounded block), `B` (horizontal bar) |

The geometry is original and exists only for Motif outlining / lockup tests. Do not vendor a third-party font into this tree.

## Expected export behavior

- **Outlined** wordmark SVG: contains `<path>` elements and no live `<text>`.
- **Semantic** wordmark SVG: keeps the characters and records `font-family`.
- License id is recorded on the export result (and as `data-motif-font-license` on the SVG).
- Missing font paths return `font_not_found`.
- Paths containing `://` are rejected before `pathlib.Path`.
