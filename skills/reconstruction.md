# Motif reconstruction

Run reconstruction via service operation `study.generate` (job API `POST /api/v1/operations`). Read receipts with MCP `get_reconstruction_receipt` → `GET /api/v1/studies/{studyId}/receipt`.

- Stages produce artifact hashes only; never expect image bytes in the receipt.
- Adopted modules land under the project designs path named by the study.
- Re-running without promote must not clobber an existing adopted design.

Do not overwrite approved designs without promote. Pass `promote: true` only when the user explicitly accepts the reconstruction.
