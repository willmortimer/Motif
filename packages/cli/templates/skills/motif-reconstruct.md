# motif-reconstruct

**Mode:** reconstruction — recover structure from references into adoptable modules.

Reconstruction produces candidate modules and artifact hashes; adoption edits sources only when the user promotes. Motif remains agent-facing substrate, not a manual vector workbench.

## Service and MCP

Loopback API on `127.0.0.1:4781` (`motif serve` or `motif dev` when it starts the service).

```bash
~/.local/bin/motif mcp --root <capsule>
```

- `reconstruct` / study flows — read receipts before trusting geometry.
- `reference_pack` loads YAML reference packs; missing file → `not_found`.
- `observe` kinds: `contours` (light background, dark stroke), `construction` (text legend). For contour/legend images, `sourceArtifactSha256` is the artwork; `artifactSha256` is the returned image.
- `segment_fit` may take `referenceId` and `contourId`.

CLI: `motif inspect`, `motif render`, `motif list` — there is no `motif reconstruct` CLI verb.

Land adopted output under configured design globs with explicit promote/adopt intent. Re-running without promote must not clobber an approved module.

Never treat auto-traced rasters as production-ready marks without human acceptance.