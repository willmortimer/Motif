# motif-publish

**Mode:** production — validate, export, and CI handoff.

Publishing means deterministic asset packs and checks inside the user project, not releasing Motif itself to npm.

## Gate

- `motif validate <selector> --json`
- `motif export <recipe> --selector <design>/<variant> --json`
- `motif ci --json`
- `motif baseline update|status --json` and `motif diff <selector> --against-baseline --json` for regression control
- `motif doctor --json` before delivery; `motif doctor --repair-links` if capsule `@motif/*` symlinks are stale

Writes go to recipe output paths; editable sources stay under `designs/` (and related globs). `.motif/output/` and cache dirs are generated (`node_modules/`, `.motif/cache/`, `.motif/tmp/`, `.motif/objects/`, `.motif/motif.sqlite` belong in gitignore).

Service tools (`export_recipe`, `qualify_artifact`, etc.) require the loopback API on `127.0.0.1:4781`.

Motif edits only through source changes you make — no vector GUI export wizard.