# Showcase — Motif end-to-end fixture

One fictional brand (**Northmark**) that exercises the main Motif loop in a single project:

| Feature | Where |
|---------|--------|
| Design args (color / number) | `north-mark`, `north-field` |
| Named variants + statuses/tags | `aurora` / `ember` / `ink`, `tag:hero` |
| Variant matrix | `AccentStudy` on `north-mark` |
| Seeded generative | `north-field` (`seed` + `ctx.random`) |
| Raw SVG design | `designs/assets/north-badge.svg` → `north-badge` |
| Project board + `dependencies` | `north-review` → `motif graph` |
| Built-in boards | brand-theme, contact-sheet, identity-comparison, safe-area, app-mockup |
| Policies | `policies.logo` + design `policies: ["logo"]` |
| Export recipes | `mark` / `favicon` / `app-icon` in config |
| Host Vite aliases | `hostIntegration.aliases["@north"]` |

## Layout

```text
examples/showcase/
├── motif.config.ts
├── designs/
│   ├── palettes.ts
│   ├── north-mark.design.ts
│   ├── north-field.design.ts
│   ├── assets/north-badge.svg
│   └── boards/north-review.board.ts
└── README.md
```

## Agent loop

```bash
pnpm install

pnpm motif doctor --json --root examples/showcase
pnpm motif list --json --root examples/showcase
pnpm motif list --tag hero --json --root examples/showcase
pnpm motif list --status candidate --json --root examples/showcase
pnpm motif inspect north-mark --schema --json --root examples/showcase

pnpm motif render north-mark/aurora --format svg,png --json --root examples/showcase
pnpm motif render north-field/primary --format svg --json --root examples/showcase
pnpm motif render north-badge --format svg --json --root examples/showcase

pnpm motif matrix north-mark --json --root examples/showcase
pnpm motif board brand-theme --design north-mark --json --root examples/showcase
pnpm motif board contact-sheet --design north-mark --json --root examples/showcase
pnpm motif board identity-comparison --designs north-mark,north-field --json --root examples/showcase
pnpm motif board north-review --json --root examples/showcase
pnpm motif board safe-area --design north-mark --json --root examples/showcase
pnpm motif board app-mockup --design north-mark --json --root examples/showcase

pnpm motif validate north-mark/aurora --json --root examples/showcase
pnpm motif export mark --selector north-mark/aurora --json --root examples/showcase
pnpm motif export favicon --selector north-mark/aurora --json --root examples/showcase
pnpm motif graph --json --root examples/showcase
pnpm motif ci --json --root examples/showcase

mise run view showcase
```

Gallery: http://127.0.0.1:4184
