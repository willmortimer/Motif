# Motif project

Use `motif list --json` or the MCP tool `list_designs` (backed by `@motif/project` `loadProject`) to discover designs, variants, and boards.

- Prefer selectors `design/variant`, `tag:<name>`, and `status:<name>`.
- Config lives in `motif.config.ts`; generated outputs stay under `.motif/`.
- Run `motif doctor` when the project root or service looks wrong.

Do not overwrite approved designs without an explicit `promote` (or equivalent promote flag). Treat adopted or baseline sources as protected until the user asks to promote.
