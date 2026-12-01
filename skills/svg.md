# Motif SVG

Author vector sources as Motif design modules; render with `motif render <selector> --json` or service operation `design.render`.

- Prefer deterministic SVG paths; avoid browser-only capture unless the adapter requires it.
- Inspect with `motif inspect <selector> --json` / `svg.inspect`.
- Validate production safety with `motif validate <selector> --json`.

Do not overwrite approved designs without promote. Export recipes write under `.motif/` — leave source modules alone until promotion is requested.
