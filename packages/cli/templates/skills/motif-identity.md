# motif-identity

**Mode:** systematization — marks, themes, lockups, and ladders as one system.

Identity modules declare marks, wordmarks, lockups, mono treatments, and theme boards. Edit those sources; recipes describe production packs — recipes ≠ designs. Motif boards compare system parts; it is not a host-app theme compiler GUI.

## Commands

- `motif list --json`, `motif board brand-theme --design <design> --json`
- `motif board identity-comparison --designs <a>,<b> --json`
- `motif graph --json`, `motif validate <selector> --json`
- `motif export <recipe> --selector <design>/<variant> --json` (recipes: `mark`, `app-icon`, `favicon`, `ios-app-icon`, `android-icon`, `macos-icon`, `social-card`)

Service-backed `qualify_identity` / `export_identity` need `127.0.0.1:4781` and MCP rooted at the capsule:

```bash
~/.local/bin/motif mcp --root <capsule>
```

Keep swatches and ladders in versioned modules, not ad hoc README tables.

Export bundles only with explicit user intent.