# motif-refine

**Mode:** refinement — tighten geometry, args, and variants on known directions.

Make small, reviewable edits to design modules and re-render. Motif compares outputs; you change the TypeScript/SVG sources. There is no in-app Bézier GUI.

- Iterate: edit source → `motif render` / `motif inspect` → `motif diff` against the last good variant.
- Keep args typed in the module; avoid parallel hard-coded color spreadsheets.
- Update baselines only when the user accepts the visual change.

Do not overwrite approved variants without promote. Do not replace the repo with scraped assets or publish `@motif/*` packages to npm from this pass.