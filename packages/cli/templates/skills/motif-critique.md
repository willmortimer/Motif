# motif-critique

**Mode:** reduction — judge options and shrink the set.

Critique records evaluations and gates; it does not silently edit marks. Sources change only when you apply an explicit decision.

## Evidence

- Start service on `127.0.0.1:4781`; MCP from the capsule:

```bash
~/.local/bin/motif mcp --root <capsule>
```

- `observe` / `observe_by_selector`: use `artwork`, `actual-size`, `contours`, `construction`. Avoid `boundary-difference` and `evaluation-board` (return `observation_unavailable`).
- Image tool results include image content when an artifact is produced.
- `compare_artifacts` — pass **leftArtifactId** and **rightArtifactId** only (no RGBA arrays).
- `evaluate` — stored critique/compare flows; does not accept inline rasters (use `compare_artifacts`).
- `validate_artifact` / `qualify_artifact` read stored receipts and bytes.

## CLI narrowing

`motif list --json` with `tag:<name>` / `status:<name>`, `motif diff`, `motif board identity-comparison --designs <a>,<b> --json`.

Retire variants by status/tags and diffs, not by deleting history without user intent.

Do not enable external uploads unless the user configured them.