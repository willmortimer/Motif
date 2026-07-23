# Brand identity example

Tilde BrandLab **Home Signal** and **Home Directory** marks, ported as Motif designs. Geometry lives only in this example — not in Motif core.

## Designs

| Design id | Variants |
|---|---|
| `tilde-home-signal` | `mint`, `cyan`, `cobalt`, `orchid`, `amber` |
| `tilde-home-directory` | `cobalt-portal`, `prompt-emerges`, `cut-threshold` |

## Commands

From the repo root (or this directory after `pnpm install`):

```bash
# Discover
pnpm motif list --json --root examples/brand-identity

# Render a colorway
pnpm motif render tilde-home-signal/mint --format svg --json --root examples/brand-identity

# Brand theme concept sheet (mark + swatches + mono + ladder)
pnpm motif board brand-theme --design tilde-home-signal --json --root examples/brand-identity

# Side-by-side identity comparison
pnpm motif board identity-comparison --designs tilde-home-signal,tilde-home-directory --json --root examples/brand-identity

# Validate / export
pnpm motif validate tilde-home-signal/mint --json --root examples/brand-identity
pnpm motif export mark --selector tilde-home-signal/mint --json --root examples/brand-identity
```

Inside this package:

```bash
cd examples/brand-identity
pnpm motif list --json
pnpm motif board brand-theme --design tilde-home-signal --json
```

## Notes

- Adapters: `svg-string` with BrandLab path geometry in `designs/geometry.ts`.
- Built-in boards (`brand-theme`, `identity-comparison`, `contact-sheet`) — no custom board modules required.
- Do not copy this string-concat geometry into Motif packages; keep BrandLab-style marks in examples.
