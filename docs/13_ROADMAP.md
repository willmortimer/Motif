# Roadmap

## Roadmap principle

Each phase should prove a complete user loop rather than add disconnected adapters.

The project should become excellent at a narrow flow before becoming broad.

---

Executable slice checklist for the first installable release: [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md). Prior-art doctrine: [17_PRIOR_ART_AND_PATTERNS.md](17_PRIOR_ART_AND_PATTERNS.md).

---

## Phase 0: contract prototype

Maps to sprint slices **S1–S4** in [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md).

Goal:

Prove the core data model before building a polished gallery.

Deliverables:

- `defineDesign`
- `defineVariant`
- Serializable argument schema
- Named variants
- Matrix variants
- Raw SVG adapter
- SVG JSX adapter
- Normalized vector artifact
- Basic CLI discovery
- Deterministic seed
- Direct SVG output
- Simple content hashing

Success test:

```text
one design module
→ multiple variants
→ deterministic SVG files
→ JSON metadata
```

---

## Phase 1: v0.1 complete loop

Maps to sprint slices **S5–S10** in [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md).

Goal:

Deliver the first genuinely useful agent-driven identity workflow — installable via `pnpm add -D motif`, including brand theme boards (not a host CSS theme compiler).

### Authoring

- Raw `.svg`
- SVG string
- SVG JSX
- `.mjs`
- Named variants
- Cartesian matrices
- Curated statuses

### Gallery

- Owned Vite server
- Preact UI
- Design grid
- Detail page
- Backgrounds
- Actual-size previews
- Variant filtering
- Stable render routes
- HMR

### Rendering

- Normalized vector artifact
- resvg rasterization
- PNG export
- WebP export
- Puppeteer Core browser driver
- Element screenshots
- Deterministic viewport and DPR

### CLI

- `init`
- `dev`
- `list`
- `inspect`
- `render`
- `capture`
- `matrix`
- `board`
- `validate`
- `export`

### Boards

- Contact sheet
- Identity comparison
- Brand theme sheet (mark, named swatches, monochrome, size ladder, lockup)
- Board dependency graph

### Inspection

- View box
- Dimensions
- Visual bounds
- Color inventory
- Embedded raster detection
- External-reference detection
- Text and font references
- Empty-render detection
- Basic small-size previews

### Packaging

- Integrated mode
- Capsule mode
- Generated `AGENTS.md`
- Project-local outputs
- Strict JSON mode

Success test:

```text
agent creates twenty logo variants
→ gallery displays them
→ contact sheet is captured
→ human selects one
→ tool validates it
→ SVG, PNG, and WebP are exported
```

---

## Phase 2: stronger vector authoring

Goal:

Make agent-authored vectors materially better than raw SVG alone.

Deliverables:

- SVG.js adapter
- Paper.js adapter
- Satori adapter
- Path and geometry inspection *(shipped: element counts, approximate visual bounds)*
- Compound path handling
- Gradient and mask inspection *(shipped: detection flags)*
- Optional SVG optimization *(shipped: lightweight `--optimize` production pass)*
- Editable versus production export modes *(shipped: `optimizeSvg` editable|production)*
- Typography specimen boards
- Font registry *(partial: fonts listed from `motif.config` on inspect)*
- Font hashing
- Live-text and outline policies

Success test:

An agent can create and refine a nontrivial vector mark using semantic geometry APIs and export clean SVG.

---

## Phase 3: generative and raster systems

Goal:

Support richer visual effects without compromising the artifact model.

Deliverables:

- p5.js adapter
- Canvas 2D adapter
- Three.js SVG adapter
- Three.js WebGL adapter
- Time and frame controls *(partial: seed/time/frame on render + inspect JSON)*
- Seeded procedural variants
- WebGL renderer pool
- Static thumbnail replacement
- Raster inspection *(shipped: dimensions, alpha, luminance)*
- Perceptual hash
- Pixel and alpha diff
- AVIF and JPEG export *(shipped)*

Success test:

A procedural or WebGL design can generate reproducible static candidates and participate in the same gallery and board workflows.

---

## Phase 4: production asset recipes

Goal:

Turn selected candidates into complete application-ready packages.

Deliverables:

- Favicon recipe *(shipped: SVG, ICO, PNGs, apple-touch, android-chrome, webmanifest)*
- ICO exporter *(shipped)*
- macOS ICNS exporter *(shipped: iconset PNGs + `.icns`)*
- iOS AppIcon asset catalog *(shipped: AppIcon.appiconset)*
- Android icon resources *(shipped: mipmap densities + playstore 512)*
- Social-card recipes *(shipped: OG / square / portrait / wide)*
- Platform safe-area previews *(shipped: `safe-area` board)*
- Manifest files *(shipped: site.webmanifest + provenance.json)*
- Configurable output destinations *(partial: under `.motif/output/export/...`; host tree copy still explicit)*
- Atomic export *(shipped: staging rename)*
- Provenance manifest *(shipped)*

Success test:

One command generates all web and application icon assets from one selected design.

---

## Phase 5: Storybook and framework bridges

Goal:

Use existing application visual states inside Motif.

Deliverables:

- Simple CSF story adapter *(shipped)*
- Portable Stories integration *(shipped: `composePortableStory`)*
- Existing Storybook capture *(shipped: `motif capture --url`)*
- React adapter *(shipped: `@motif/adapter-react`)*
- Vue adapter *(shipped: `@motif/adapter-vue`)*
- Svelte adapter *(shipped: `@motif/adapter-svelte`)*
- Solid adapter *(shipped: `@motif/adapter-solid`)*
- Explicit host Vite integration *(shipped: `motifHostPlugin` + `hostIntegration`)*
- Application mockup boards *(shipped: `app-mockup` board)*

Success test:

A brand mark can be rendered inside real application components and compared across light and dark states.

---

## Phase 6: agent ecosystem

Goal:

Make Motif a standard tool for coding agents.

Deliverables:

- MCP server *(shipped: `@motif/mcp` / `motif mcp`)*
- Editor commands *(shipped: VS Code tasks in `@motif/editor-bundle`)*
- VS Code extension *(deferred: tasks + MCP cover the loop; full extension later)*
- Cursor integration guidance *(shipped: editor-bundle mcp.json example)*
- Generated skills/instructions *(shipped: `AGENTS.md` / init templates)*
- CI summaries *(shipped: `motif ci`)*
- Pull-request artifact bundles *(shipped: `.motif/ci/<stamp>/`)*
- Baseline diffing *(shipped: `motif baseline` + `diff --against-baseline`)*
- Candidate comments or annotations *(shipped: `annotations.json` in CI bundle)*
- Machine-readable board graph *(shipped: `motif graph` + board `dependencies`)*

Success test:

An agent can discover, modify, render, inspect, validate, and export through structured tools without shell scraping.

---

## Phase 7: richer formats

Potential adapters:

- Rough.js
- Two.js
- Zdog
- CanvasKit
- Lottie
- Rive
- Mermaid
- Vega-Lite
- D3
- Graphviz
- Python bridge
- Custom WASM renderers

Potential exports:

- PDF
- Animated WebP
- GIF
- Frame sequence
- Video
- Sprite sheets

These should be demand-driven.

---

## Phase 8: collaboration and remote workflows

Only after the local product is excellent.

Potential features:

- Shareable review links
- Hosted board snapshots
- Team comments
- Pull-request previews
- Remote rendering
- Browser matrix
- GPU rendering
- Artifact history
- Candidate review

The local workflow must remain complete and free of cloud dependency.

---

## Near-term implementation sequence

A practical build order:

1. Define schemas and selectors.
2. Implement project discovery.
3. Implement raw SVG normalization.
4. Implement SVG JSX evaluation.
5. Add variant resolution.
6. Add deterministic render context.
7. Add CLI `list`, `inspect`, and `render`.
8. Add resvg and Sharp.
9. Build the Vite plugin and virtual manifest.
10. Build the Preact gallery.
11. Add stable render routes.
12. Add Puppeteer Core capture.
13. Add boards and contact sheets.
14. Add validation policies.
15. Add integrated and capsule initialization.
16. Add Paper.js.
17. Add Satori.
18. Add p5.js.
19. Add Three.js.
20. Add export recipes.

---

## Explicitly deferred

Do not prioritize these before the core loop is excellent:

- Vector GUI editor
- Drag-and-drop layout editor
- Collaborative canvas
- Built-in model chat
- Plugin marketplace
- Figma import/export
- Full animation timeline
- Cloud account system
- Proprietary design-document format
- Custom path geometry engine
- Full Storybook replacement
- Native desktop wrapper

---

## Release framing

### v0.1

Agent-native SVG and identity workbench.

### v0.2

Advanced vector authoring and inspection.

### v0.3

Generative, Canvas, and WebGL systems were the original framing. v0.3B integrated revision-addressed rendering, native raster, reconstruction, and the gallery loop. v0.3C closes the production gaps that review found in that milestone.

**Supported in v0.3C.** Separate design-revision and render-identity hashes, qualification of stored bytes, service-backed boards and identity export, batch raster, resolved inspection, project binding, persisted compare preferences, and three generated concepts under `fixtures/reconstruction/real/`.

**Experimental.** Automatic regularization of those generated rasters. The receipt rejects the traces. The adopted marks are agent-authored parametric designs. Perceptual checks remain numeric.

**Absent.** Skia as the default engine, Kurbo, differentiable rendering, a pen tool, new adapters, MCP SDK v2, and optical refinement. v0.3C does not claim the original generative framing.

### v0.4

Creative intelligence on the v0.3C service: ranked contour hypotheses, unadopted relationship graphs, advisory optical measurement, visual evaluation, and construction, identity, and type workspaces. The earlier “production app-icon recipes” line is the identity page’s 16–64 responsive ladder, not a separate recipe product.

**v0.4.1 (adoption pin).** `scripts/install-motif.sh` laid down a partial runtime **0.4.1**; capsule hosts recorded `"motif":{"runtime":"0.4.1"}` without unpublished `@motif/*` deps. That pin is not rewritten.

**v0.4.2 (corrective pin).** A staged install of the Node workspace, Python venv, `motif-svg`, gallery, and `~/.local/bin/motif`. Capsules pin `"motif":{"runtime":"0.4.2"}`. The launcher reads that pin; `MOTIF_RUNTIME` is a visible override; the global command does not fall back to a checkout. Health identifies project and runtime. Optical studies merge one override, enforce raster size, and publish one contact sheet. Observations render and MCP returns the PNG. Color.js replaces the approximate color lab. Survival reports per-component loss and real minimum thickness. Discovery is bounded. Packs fail on a missing file. Migration 008 allows two semantic rows for one sha256. GitHub Actions stays deferred.

**Supported.** Segment fit (including `referenceId` / `contourId`), joint shared parameters, relationship hypotheses that stay unadopted, visual metrics with regression and identity purpose, optical measurement and study, construction isolate and numeric drafts, declared radius handles, the identity system view, and wordmark pair spacing.

**Deferred until a real branding session.** Generating brand artwork, Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** A pen tool, a model provider, and any change to the registered-project binding.

### v0.5

Storybook and application-context integration.

### v1.0

Stable design-module schema, adapter API, CLI JSON protocol, deterministic rendering, production exports, and complete local workflow.
