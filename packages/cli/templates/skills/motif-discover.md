# motif-discover

**Mode:** orientation — map what already exists before editing.

Motif is substrate for render, compare, inspect, validate, and export. You edit ordinary source files (design modules, boards, recipes); Motif is not a vector GUI and does not own a canvas pen tool.

## CLI (capsule)

- Run through `~/.local/bin/motif` when using the pinned runtime (`package.json` → `motif.runtime`, currently **0.4.2**). Missing pin directories error; no checkout fallback. Only `MOTIF_RUNTIME` overrides the pin (`motif doctor --json` → `runtimeOverride` when set).
- `motif doctor --json` — environment, project, adapters; `motif doctor --repair-links` fixes stale `node_modules/@motif/*` symlinks (not automatic).
- `motif list --json`, `motif inspect <selector> --schema --json`, `motif discover --json`, `motif graph --json`.

## Selectors

`example/default`, `tag:<name>`, `status:<name>`.

## Host discovery

If `motif.config.ts` sets `discovery.hostRoot` (relative, e.g. `".."`), `discovery.include` is **required**. `projectRoot` is this capsule; `hostRoot` in JSON is the absolute host. Paths are relative to the host — never scan the full host without `include`.

## MCP

Service tools need `127.0.0.1:4781`. Start MCP from the **capsule** directory:

```bash
~/.local/bin/motif mcp --root <capsule>
```

Read-only discovery: `discover_summary` (uses `motif discover --json` when no HTTP discover route is mounted).

Discover only. Do not scrape third-party repos for reference brands, invent placeholder company names, or publish packages to npm.