# Motif geometry

Use service operations `geometry.measure` and `geometry.fit` (via `POST /api/v1/operations`) for bounds, paths, and primitive fits. MCP `observe` kinds `construction` and `contours` return `{kind, artifactId}` refs — not inline geometry dumps.

- Prefer construction graphs and measurement certainty codes from contracts.
- Keep fitting residuals in receipts; do not invent CAD solvers.

Do not overwrite approved designs without promote. Fitting results are candidates until the user promotes them into a design module.
