# Motif production

Ship assets with `motif export <recipe> --json` / `identity.export` and validate with `motif validate` before handoff. CI uses `motif ci --json`.

- Keep recipes ≠ designs: recipes describe production packs; designs remain editable sources.
- Diff regressions with `motif diff` / baselines; do not silently refresh baselines.

Do not overwrite approved designs without promote. Production writes go to export/output paths — never replace an approved design module unless promote was requested.
