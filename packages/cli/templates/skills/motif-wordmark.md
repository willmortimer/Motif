# motif-wordmark

**Mode:** refinement (typographic) — wordmarks and logotypes in source.

Wordmarks live in design modules like any other mark: edit paths, spacing, and variant args in code. Motif renders and inspects; it does not provide a live letterspacing GUI.

## Shaping and export

- Outline export places glyphs from the HarfBuzz sequence when **uharfbuzz** is available.
- Without uharfbuzz, outline export fails with `shaping_unavailable` — do not treat fontTools advance spacing as shaped geometry.
- Semantic export may still emit `<text>` with an honest `shaping_code`. Font sha256 and license stay on the result.

## CLI

- `motif render <selector> --json`, `motif inspect <selector> --schema --json`, `motif validate <selector> --json`
- `motif export <recipe> --selector <design>/<variant> --json` after validation
- Compare lockups with `motif board identity-comparison --designs <a>,<b> --json`

Do not import untraced web fonts without license review.