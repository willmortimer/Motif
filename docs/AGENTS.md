# Motif Agent Instructions

This file is a template for the `AGENTS.md` that `motif init` should generate inside a user's project.

## Purpose

Use Motif to author, render, compare, inspect, validate, and export visual artifacts in this repository.

## Capability boundary

**Supported.** `motif list`, `motif render`, `motif inspect`, `motif validate`, `motif board`, `motif export`, `motif diff`, `motif job list`, `motif discover`, and `motif palette extract` (discover and palette extract are read-only). `motif init --capsule` writes this file under `motif/AGENTS.md` and `motif/skills/` (discover, explore, reconstruct, refine, critique, wordmark, identity, publish). It does not modify a host `AGENTS.md`; integrated init skips an existing host `AGENTS.md`; init writes nothing when a scaffold target already exists. Capsule hosts pin runtime **0.4.2** in `package.json` as `{"private":true,"motif":{"runtime":"0.4.2"}}` without unpublished `@motif/*` dependencies. The launcher reads that pin. `MOTIF_RUNTIME` may override it, and `motif doctor` says so. `~/.local/bin/motif` does not fall back to a git checkout. `motif dev` reuses the loopback service only when project root and runtime version match, and stops a service it started if the gallery fails to start. `motif render` without `--service` stays local and names its raster backend. With the service running, MCP tools `list_designs`, `render_design`, `inspect_artifact`, `compare_artifacts`, `validate_artifact`, `qualify_artifact`, `render_board`, `export_recipe`, `qualify_identity`, `export_identity`, `reconstruct`, `evaluate`, `adopt`, `jobs`, `observe`, `observe_by_selector`, `reference_pack`, `discover_summary`, `segment_fit`, `optical_measure`, and `optical_study` call that service. `compare_artifacts` compares stored artifact ids. `discover_summary` uses `motif discover --json` when no HTTP discover route is mounted. `segment_fit` accepts `referenceId` and `contourId`. `evaluate` may submit stored rasters to `evaluation.compare`; it does not accept RGBA arrays and does not generate critique. `validate_artifact` reads a stored receipt. `qualify_artifact` loads stored bytes. Segment fit, relationship hypotheses, reference packs, and optical measurements are service evidence. They do not edit the design module. Source colors (CSS, JSON tokens, colorsets) stay distinct from observed PNG colors; adopting a palette is a separate write. DTCG 2025.10 is an export format, not a host CSS compiler.

**Experimental.** Reconstruction studies write a design module only through adopt. Automatic traces of a textured raster are not a production mark until a person accepts them.

**Deferred until a real branding session.** Generating brand artwork, Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** Do not ask Motif to call a model provider, add a pen tool, or switch the MCP SDK to v2. Do not treat `motif-svg measure` or Kurbo as replacements for Paper.js or `@motif/geometry`. `get_design_schema` is not a tool. `motif reconstruct`, `motif evaluate`, and `motif adopt` are not CLI verbs.

The primary source files are ordinary project files. Generated outputs live under `.motif/` unless an export recipe explicitly writes to an application asset directory.

## Common commands

```bash
motif init --capsule    # writes motif/AGENTS.md + motif/skills/ only
motif doctor --json
motif list --json
motif discover --json   # read-only project summary
motif palette extract <selector> --json   # read-only; adopt palette separately
motif inspect <selector> --schema --json
motif variants <design> --json
motif render <selector> --format svg,png,webp,jpeg,avif [--optimize] --json
motif inspect <design>/<variant> --json   # includes artifact geometry/color report when SVG
motif capture <selector> --json
motif matrix <design> --json
motif board <board> --json
motif diff <left> <right> --mode bounds|pixel --json
motif validate <selector> --json
motif export <recipe> --json
# recipes: mark | app-icon | favicon | ios-app-icon | android-icon | macos-icon | social-card
motif capture --url http://127.0.0.1:6006/iframe.html?id=button--primary --json
motif board safe-area --design <id> --json
motif board app-mockup --design <id> --json
motif graph --json
motif baseline update|status --json
motif diff <selector> --against-baseline --mode bounds|pixel --json
motif ci --json
motif mcp [--root <dir>]
motif clean [--output] [--screenshots]
```

`render` and `matrix` JSON include `cache: "hit"` or `cache: "miss"`.

## Selectors

```text
<design>
<design>/<variant>
tag:<name>          # e.g. tag:featured
status:<name>       # e.g. status:candidate
boards/<board-id>
file:designs/logo.svg
```

Use `motif doctor --json` to verify environment, project config, Chrome, and registered adapters.

## Optional adapters

Install adapter packages when a design declares a non-core `adapter` field:

| Package | Adapter id |
|---|---|
| `@motif/adapter-paper` | `paper` |
| `@motif/adapter-svgjs` | `svgjs` |
| `@motif/adapter-satori` | `satori` |
| `@motif/adapter-p5` | `p5` |
| `@motif/adapter-canvas` | `canvas-2d` |
| `@motif/adapter-three` | `three-svg`, `three-webgl` |
| `@motif/adapter-storybook` | `storybook-csf` |
| `@motif/adapter-react` | `react` |
| `@motif/adapter-vue` | `vue` |
| `@motif/adapter-svelte` | `svelte` |
| `@motif/adapter-solid` | `solid` |

End-to-end fixture covering args, variants, matrix, seed, raw SVG, boards, policies, exports, and graph: `examples/showcase/` (`mise run view showcase`).

## Workflow

1. Discover existing designs and variants.
2. Inspect the design schema.
3. Read the source file before editing it.
4. Preserve curated and final variants unless the user explicitly asks to replace them.
5. Create new exploratory variants rather than overwriting selected candidates.
6. Render after meaningful changes.
7. Inspect both the image and structured metadata.
8. Preview marks at small actual sizes.
9. Use boards or contact sheets when presenting multiple candidates.
10. Validate before exporting production assets.
11. Report the exact selectors and output paths.

## Source conventions

Typical files:

```text
designs/**/*.design.ts
designs/**/*.design.tsx
designs/**/*.design.mjs
designs/**/*.svg
designs/boards/**/*.board.tsx
```

Project configuration:

```text
motif.config.ts
```

Generated files:

```text
.motif/cache/
.motif/output/
.motif/screenshots/
```

## Determinism

Always use explicit values when a design is procedural:

- Seed
- Time
- Frame
- FPS
- Canvas size
- Device pixel ratio

Do not use uncontrolled global randomness.

## Variant conventions

Statuses:

```text
exploratory
candidate
featured
rejected
final
```

Prefer:

- Descriptive IDs
- Stable parameter names
- Small focused matrices
- Curated named variants for important candidates
- Deterministic generated IDs

Avoid:

- Renaming final variants without reason
- Deleting rejected variants when they remain useful evidence
- Generating thousands of combinations without filters
- Hiding major visual changes inside unrelated refactors

## Output discipline

When invoking CLI commands programmatically:

- Use `--json`
- Parse stdout as JSON
- Treat stderr as diagnostics
- Check the exit code
- Verify artifact hashes and paths
- Do not scrape the human gallery

## Visual review

For marks and icons, always inspect:

- Transparent background
- White background
- Dark background
- 16 px
- 24 px
- 32 px
- 64 px
- Large preview
- Visual bounds
- Vector-safety status

## SVG rules

For production logo assets:

- Preserve a valid view box
- Avoid external references
- Avoid embedded raster images
- Avoid scripts and event handlers
- Avoid accidental text dependencies
- Use explicit fills and strokes
- Validate before export

## Browser capture

Use browser capture for:

- HTML/CSS
- Storybook
- WebGL
- Full boards
- Application mockups

Use direct SVG rendering for:

- Raw SVG
- SVG JSX
- Paper.js SVG
- SVG.js
- Satori
- Three.js SVGRenderer

Do not use a browser merely to convert known SVG into PNG.

## Presenting work

When showing multiple candidates:

- Generate a contact sheet or board
- Label variants clearly
- Use consistent scale and backgrounds
- Include actual-size previews
- Identify the exact selector for each candidate
- Distinguish exploratory from recommended candidates

## Safety

Treat project design modules as executable code.

Do not enable external network access unless the task requires it.

Do not modify application production assets until the user selects a candidate or explicitly requests an export recipe.
