# Stack and Dependencies

## Primary language

### TypeScript

TypeScript should define the core implementation because Motif is fundamentally a browser-and-tooling project.

It provides:

- Native Vite integration
- Browser APIs
- Strong adapter typing
- JSX and TSX support
- Easy package distribution
- Strong coding-agent familiarity
- Direct compatibility with Storybook and JavaScript graphics libraries

Python should not be the primary stack.

Python adapters may be useful later for:

- Pillow
- Cairo
- Matplotlib
- Scientific diagrams
- Existing data-visualization workflows

Those adapters should communicate through the same artifact protocol rather than defining the architecture.

## Package manager

### pnpm

pnpm is the recommended development and installation path because it is:

- Fast
- Space efficient
- Strong for monorepos
- Compatible with modern JavaScript tooling
- Easy to use inside a nested capsule directory

Motif must not require the host project to use pnpm.

Supported invocation paths should eventually include:

- `pnpm`
- `npm`
- `npx`
- `yarn`
- `bun`
- `bunx`

The generated capsule should include its own lockfile.

## Development server and bundler

### Vite

Vite is the correct foundation because Motif needs:

- Fast startup
- HMR
- Virtual modules
- Plugin hooks
- TSX transforms
- Browser and worker builds
- Programmatic server control
- Explicit filesystem restrictions

Motif should use Vite as an embedded service rather than scaffold a normal application into every repository.

## Current stack (v0.4.2)

**Supported.** TypeScript packages, pnpm in this repo, Vite, React 19 gallery, Python service (`uv`), and Rust `motif-svg` on resvg 0.50. The native binary serves `render`, `batch`, `resolved`, and Kurbo-backed `measure` (length, nearest point, extrema, flattening only on `native/motif-svg`). MCP stays on `@modelcontextprotocol/sdk` `^1.12.1`. The service database is SQLite. Python fitting uses NumPy, OpenCV, SciPy `least_squares` (`scipy>=1.14`), and scikit-image next to SciPy for raster analysis. `@motif/project` adds **colorjs.io** and **postcss** for discover and palette work. The gallery color lab and PNG palette clustering also use **colorjs.io**; PNG reads use **sharp**. Reference packs use **PyYAML**. Wordmarks use fontTools. The gallery stays on React 19. Pin **0.4.2** installs via `scripts/install-motif.sh` under `~/.local/share/motif/versions/0.4.2` with a Node workspace, Python venv, `motif-svg`, and gallery. Optical studies render through the Node `design.render` worker, then measure stored PNGs at 16, 24, and 32 px. Survival thickness is the thin end of a skeleton-sampled distance transform.

**Experimental.** VTracer faithful tracing and OpenCV fitting remain in the reconstruction service. Synthetic fixtures cover them. On textured generated rasters they follow grain instead of recovering an editable mark.

**Deferred until a real branding session.** Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** Skia as the default path engine, a differentiable renderer, a long-lived raster daemon, a pen tool, a model provider, and Kurbo as a replacement for Paper.js or `@motif/geometry`.

## Previous stack note (v0.3C)

**Supported.** TypeScript packages, pnpm in this repo, Vite, React 19 gallery, Python service (`uv`), and Rust `motif-svg` on resvg 0.50. The native binary serves `render`, `batch`, and `resolved`. MCP stays on `@modelcontextprotocol/sdk` `^1.12.1`. The service database is SQLite, including compare preferences.

**Experimental.** VTracer faithful tracing and OpenCV fitting remain in the reconstruction service. Synthetic fixtures cover them. On textured generated rasters they follow grain instead of recovering an editable mark.

**Absent.** Skia, Kurbo, a differentiable renderer, a long-lived raster daemon, and MCP SDK v2.

## Gallery UI

### React

The built-in gallery is React 19. Earlier drafts specified Preact; the implemented gallery did not stay on that plan.

### Preact

Preact was the original gallery proposal.

Reasons:

- Small runtime
- React-like component model
- Excellent Vite compatibility
- Adequate ecosystem
- Simple mental model for contributors
- Low overhead for an internal tool surface

The authoring API should not require Preact.

SVG strings, `.mjs`, raw `.svg`, and adapter-native definitions remain valid.

## SVG rasterization

### resvg

resvg should handle deterministic SVG rasterization.

Responsibilities:

- SVG to PNG
- SVG to raw RGBA where useful
- Consistent headless rendering
- No browser requirement
- Predictable behavior for production asset generation

The Node-native implementation can be used initially.

WASM may later support browser-only previews or portable environments.

## Raster encoding and resizing

### Sharp

Sharp should handle:

- PNG
- WebP
- AVIF
- JPEG
- Resizing
- Density changes
- Thumbnail generation
- Raw-pixel conversion
- Color and alpha operations

resvg and Sharp serve different roles:

```text
SVG semantics and rasterization → resvg
Raster resizing and encoding     → Sharp
```

## Browser automation

### Puppeteer Core

The first browser driver should use `puppeteer-core`.

Benefits:

- No automatic Chromium download
- Smaller dependency footprint than full Puppeteer
- Direct control of an installed Chrome, Chromium, or compatible browser
- Element screenshots
- Viewport capture
- DOM evaluation
- Font and readiness checks

The tool should discover suitable installed browsers and also allow an explicit executable path.

### Direct Chrome DevTools Protocol

A later browser driver should speak CDP directly.

Reasons to defer it:

- The browser-driver contract should stabilize first
- Puppeteer Core already solves connection and lifecycle edge cases
- Direct CDP adds maintenance cost
- Most of the early product value is elsewhere

Reasons to add it later:

- Smaller dependency graph
- More exact control
- Faster startup in some environments
- Better portability into daemonized or remote-render contexts

## Schema validation

### Internal validation

Use a schema library internally, likely Zod or a lightweight equivalent.

Do not expose Zod schemas as the project protocol.

Public argument schemas should be serializable JSON-compatible data so they can be consumed by:

- CLI
- Gallery
- Agent
- MCP
- CI
- Native clients
- Other languages

## Cache index

### Phase 1: JSON

Use a JSON cache index while the dependency model is simple.

### Phase 2: SQLite

Move to SQLite when implementing:

- Board dependency graphs
- Artifact provenance queries
- Incremental invalidation
- LRU cleanup
- Variant history

Binary objects should remain in content-addressed files.

## SVG optimization

### SVGO or a constrained equivalent

Optimization should be optional and policy-aware.

A production logo export may remove metadata and simplify paths.

An editable source export may preserve:

- IDs
- grouping
- semantic names
- editor metadata
- human-readable structure

Never mutate the canonical source by default.

## Hashing

Use a fast cryptographic content hash.

Potential choices:

- BLAKE3 for internal cache keys
- SHA-256 for portable artifact reporting

The CLI can report SHA-256 even if the internal cache uses BLAKE3.

## Image comparison

Start with:

- Pixel difference
- Alpha difference
- Perceptual hash
- Bounding-box comparison

Later additions:

- SSIM
- Edge-map comparison
- Small-size legibility heuristics
- Perceptual clustering
- Candidate deduplication

## Fonts

Font handling requires a dedicated registry.

The initial registry should support:

- Local font files
- System font names
- Project asset paths
- Explicit fallback stacks
- Font hashing
- Readiness checks
- Optional font embedding in SVG exports

Network-fetched fonts should be disabled in deterministic mode unless explicitly allowed.

## Configuration

Use TypeScript or JavaScript configuration:

```text
motif.config.ts
motif.config.mjs
```

A JSON format can be added for simpler repositories, but advanced recipes and adapters benefit from executable config.

## CLI framework

The CLI should use a small, typed command framework or a focused parser.

Requirements:

- Reliable subcommands
- Strict `--json`
- Completion support
- Good exit codes
- No noisy banners in machine mode
- Structured errors
- Cross-platform paths

Avoid a framework that makes cold start noticeably slow.

## Logging

Human mode:

- Concise, readable diagnostics
- Render timing
- Cache hits
- Validation summaries

Machine mode:

- stdout: JSON only
- stderr: diagnostics
- exit code: success or categorized failure

## Testing

### Unit tests

- Argument schema
- Variant resolution
- Cache keys
- Artifact normalization
- Export recipes
- Policy evaluation
- Board DAG
- Browser discovery

### Golden tests

- SVG normalization
- Raster output
- Contact sheets
- Small-size previews
- Export bundles

### Browser tests

Use the browser-driver abstraction rather than importing Puppeteer throughout tests.

### Adapter conformance tests

Every adapter should pass a standard suite:

- Deterministic render
- Transparent background
- Size override
- Readiness
- Disposal
- Cache stability
- Error propagation
- Capability accuracy

## Documentation site

A documentation site can use:

- VitePress
- Astro
- A small custom Vite/Preact site

It should not be required at runtime.

## Why not Python first

A Python-first implementation would make these harder:

- Native Vite ownership
- Preact gallery integration
- TSX authoring
- Storybook compatibility
- Browser-based adapters
- JavaScript graphics libraries
- npm package installation
- direct use in frontend repositories

Python remains valuable as a future adapter runtime.

## Why not Storybook as the core

Storybook is broader and heavier than Motif's initial need.

Motif needs:

- Artifact normalization
- Vector/raster distinction
- Production export recipes
- Structured design matrices
- Deterministic graphics rendering
- Agent-first JSON CLI
- Brand-specific inspection policies

Storybook support should be a bridge, not the foundation.

## Why not Playwright initially

Playwright is excellent for browser testing, but Motif only needs a focused rendering and screenshot surface.

Puppeteer Core offers:

- Existing-browser control
- Lower conceptual overhead
- Direct element capture
- A smaller initial contract

A direct CDP driver can later reduce the dependency further.
