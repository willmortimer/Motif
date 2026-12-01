# Motif critique

Store evaluation preferences with `POST /api/v1/evaluations` (EvaluationRecord). Read them with `GET /api/v1/evaluations/{id}`. MCP `observe` kind `evaluation-board` returns an artifact id when rendered.

- Areas: `engineering`, `perceptual`, `creative`. Set `gate` when the record should block promotion.
- The critique provider is off by default; do not upload references to an external model unless the user configures and enables it.
- This path records judgments only — it does not call critique automatically.

Do not overwrite approved designs without promote.
