# Motif artboards

Human review uses the gallery artboard; agents use `motif board`, `motif matrix`, and MCP `observe` kinds `artwork`, `actual-size`, and `boundary-difference`.

- Observations return `{kind, artifactId}` — fetch or open the artifact by id; do not expect inline PNGs from MCP.
- If `artifactId` is null with `observation_not_rendered`, render/capture first via the service or CLI, then observe again.

Do not overwrite approved designs without promote. Artboard selections are review state, not automatic source edits.
