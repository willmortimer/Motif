# motif-publish

**Mode:** production — validate, export, and CI handoff.

Publishing here means deterministic asset packs and checks inside the user project, not releasing Motif itself to npm.

- Run `motif validate`, `motif export <recipe> --json`, and `motif ci --json` before delivery.
- Write exports to recipe output paths; keep editable sources under `designs/` (and related globs).
- Diff against baselines; refresh baselines only when the user accepts regression or improvement.

Motif still edits only through source changes you make — no vector GUI export wizard. Do not publish CLI/core packages, scrape third-party repos for assets, or ship placeholder brands.