# v0.2 Sprint Checklist

Living checklist for the **advanced vector authoring and inspection** wave. Update status as slices land.

## Definition of done

From a packed `motif` install (see `pnpm smoke:pack`):

```bash
motif doctor --json --root <project>
motif list --json
motif render <design>/<variant> --format svg --json          # cache: hit|miss
motif matrix <design> --json
motif diff <left> <right> --mode bounds --json
motif clean
motif render paper-mark/Default --format svg --json --root examples/adapters-vector
```

Acceptance demo:

1. Packed `motif` tarball installs without `workspace:` in the lockfile
2. `motif doctor` reports project, Chrome, and adapter health
3. `motif render` reports `cache: hit|miss` via `@motif/cache`
4. `tag:` and `status:` selectors resolve unambiguously
5. `motif matrix` and `motif diff` produce structured JSON
6. Gallery filters, `/compare`, and `/board/:id` routes work with HMR
7. Vector adapters (paper, svgjs, satori) render from `examples/adapters-vector`
8. Generative and browser adapters have working examples (p5, canvas-2d, three, storybook-csf)

## Locked for this sprint

- **No npm publish** — tarball pack smoke only
- **Root package:** `motif-monorepo`; publishable meta package: `motif`
- **Cache:** `@motif/cache` JSON index under `.motif/cache/`
- **Adapters optional** — heavy engines stay separate packages; core pipeline stays light
- **CLI `--json` purity** — stdout JSON only; diagnostics on stderr; exit codes per [07_AGENT_CLI_AND_PROTOCOL.md](07_AGENT_CLI_AND_PROTOCOL.md)

See [17_PRIOR_ART_AND_PATTERNS.md](17_PRIOR_ART_AND_PATTERNS.md) and [14_OPEN_QUESTIONS_AND_DECISIONS.md](14_OPEN_QUESTIONS_AND_DECISIONS.md).

---

## Sprint slices (h1–h8)

| Slice | Status | Goal |
|---|---|---|
| **h1** Cache | done | `@motif/cache` content-addressed store; render `cache: hit\|miss` |
| **h2** Matrix + diff | done | `motif matrix`, `motif diff` (bounds / pixel modes) |
| **h3** Doctor + clean | done | `motif doctor` (env, project, Chrome, adapters); `motif clean` |
| **h4** Selectors + protocol | done | `tag:` / `status:` selectors; `--json` purity; exit codes in docs/07 |
| **h5** Gallery UX | done | Filters, `/compare`, `/board/:id`, HMR |
| **h6** Vector adapters | done | `@motif/adapter-paper`, `adapter-svgjs`, `adapter-satori`; `examples/adapters-vector` |
| **h7** Generative + browser adapters | done | p5, canvas-2d, three-svg/webgl, storybook-csf; generative + storybook examples |
| **h8** Integration smoke + docs | done | Extended `pnpm smoke:pack`; this checklist; AGENTS.md updates |

### Dependency sketch

```text
h1 → h2 ─┐
h3 ──────┤
h4 ──────┼→ h8
h5 ──────┤
h6 ──────┤
h7 ──────┘
```

h1–h7 are largely parallel after v0.1 (S10); h8 proves the wave hangs together.

---

## Command cheat sheet

### Project lifecycle

```bash
motif init
motif dev
motif doctor --json
motif clean [--output] [--screenshots]
```

### Discovery

```bash
motif list --json
motif inspect <selector> --schema --json
motif variants <design> --json
```

Selectors support `tag:<name>` and `status:<name>` (e.g. `tag:featured`, `status:candidate`).

### Rendering

```bash
motif render <selector> --format svg,png,webp --json
motif capture <selector> --json
motif matrix <design> --json
motif board <board> --json
```

Render JSON includes `cache: "hit"` or `cache: "miss"`.

### Analysis

```bash
motif diff <left> <right> --mode bounds|pixel --json
motif validate <selector> --json
```

### Export

```bash
motif export <recipe> --json
```

### Adapters (optional packages)

| Package | Adapter id | Use |
|---|---|---|
| `@motif/adapter-paper` | `paper` | Paper.js Bézier / compound paths |
| `@motif/adapter-svgjs` | `svgjs` | SVG.js scene graph |
| `@motif/adapter-satori` | `satori` | JSX → SVG (OG images, badges) |
| `@motif/adapter-p5` | `p5` | Generative sketches |
| `@motif/adapter-canvas` | `canvas-2d` | Canvas 2D API |
| `@motif/adapter-three` | `three-svg`, `three-webgl` | Three.js SVGRenderer / WebGL |
| `@motif/adapter-storybook` | `storybook-csf` | Storybook CSF stories |

Install adapters in the host project; register via design `adapter` field. `motif doctor` lists registered adapters.

---

## Out of v0.2

- npm registry publish
- Host CSS theme compiler
- MCP / cloud / native desktop
- ICO / ICNS catalogs

---

## Relation to roadmap

[13_ROADMAP.md](13_ROADMAP.md) v0.2 maps to **h1–h8**. v0.1 checklist: [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md).
