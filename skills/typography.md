# Motif typography

Work typography through Motif identity/type surfaces and render selectors that expose type specimens. Prefer `motif render` / `design.render` for specimens; use MCP `observe` kind `actual-size` for true-size previews (`{kind, artifactId}`).

- Keep font files project-local; do not fetch remote fonts in deterministic CI mode.
- Outline conversion belongs to production export recipes, not ad-hoc source edits.

Do not overwrite approved designs without promote. Specimen candidates stay exploratory until promoted.
