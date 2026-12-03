# motif-refine

**Mode:** refinement — tighten geometry, args, and variants on known directions.

Make small, reviewable edits to design modules and re-render. You change TypeScript/SVG sources; Motif compares outputs. No in-app Bézier GUI.

## Loop

Edit source → `motif render <selector> --json` → `motif inspect <selector> --json` → `motif diff <left> <right> --mode bounds|pixel|alpha --json`.

- `motif validate <selector> --json` before treating a variant as production-ready.
- `motif baseline update|status --json` and `motif diff <selector> --against-baseline --json` for controlled drift.
- Contours/construction observations (service on `127.0.0.1:4781`) help verify geometry; measurements refer to the artwork.

Keep args typed in the module. Update baselines only when the user accepts the visual change.

Do not overwrite approved variants without explicit promotion.