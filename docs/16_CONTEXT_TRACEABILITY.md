# Context Traceability

This checklist maps the original project discussion into the documentation set so the key decisions are not lost.

## Core framing

- Repository-local visual-design harness: `README.md`, `01_PRODUCT_VISION.md`
- Brand-identity Storybook for agents with a human-viewable layer: `README.md`, `01_PRODUCT_VISION.md`, `08_GALLERY_AND_HUMAN_UX.md`
- Instantly droppable into repositories regardless of stack: `README.md`, `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Agent as editor; tool as renderer, workbench, evidence surface, and exporter: `README.md`, `02_DESIGN_PRINCIPLES.md`
- Not a miniature Figma or general vector editor: `01_PRODUCT_VISION.md`, `13_ROADMAP.md`
- Product name Motif: `01_PRODUCT_VISION.md`, `14_OPEN_QUESTIONS_AND_DECISIONS.md`

## Stack decisions

- TypeScript as the primary implementation language: `04_STACK_AND_DEPENDENCIES.md`
- pnpm recommended but not required by the host repository: `04_STACK_AND_DEPENDENCIES.md`, `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Vite owned and embedded by Motif: `03_ARCHITECTURE.md`, `04_STACK_AND_DEPENDENCIES.md`
- Preact for the gallery: `04_STACK_AND_DEPENDENCIES.md`, `08_GALLERY_AND_HUMAN_UX.md`
- Python deferred to a future adapter runtime: `04_STACK_AND_DEPENDENCIES.md`, `05_FORMATS_AND_ADAPTERS.md`
- resvg for deterministic SVG rasterization: `04_STACK_AND_DEPENDENCIES.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Sharp for raster resizing and encoding: `04_STACK_AND_DEPENDENCIES.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Puppeteer Core first, direct CDP later: `03_ARCHITECTURE.md`, `04_STACK_AND_DEPENDENCIES.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- No full Playwright dependency required for the core use case: `04_STACK_AND_DEPENDENCIES.md`

## Authoring methods

- Raw SVG: `05_FORMATS_AND_ADAPTERS.md`
- SVG strings and templates: `05_FORMATS_AND_ADAPTERS.md`
- SVG JSX/TSX: `05_FORMATS_AND_ADAPTERS.md`, `06_DESIGN_MODULE_SPEC.md`
- `.mjs`: `05_FORMATS_AND_ADAPTERS.md`, `06_DESIGN_MODULE_SPEC.md`
- SVG.js: `05_FORMATS_AND_ADAPTERS.md`
- Paper.js: `05_FORMATS_AND_ADAPTERS.md`
- Satori: `05_FORMATS_AND_ADAPTERS.md`
- HTML/CSS: `05_FORMATS_AND_ADAPTERS.md`, `08_GALLERY_AND_HUMAN_UX.md`
- p5.js: `05_FORMATS_AND_ADAPTERS.md`
- Canvas 2D: `05_FORMATS_AND_ADAPTERS.md`
- Three.js SVG and WebGL as separate modes: `05_FORMATS_AND_ADAPTERS.md`
- Storybook files and existing Storybook instances: `11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md`
- Future Rough.js, Two.js, Zdog, CanvasKit, Lottie, Rive, Mermaid, Vega-Lite, D3, Graphviz, Python, and WASM adapters: `05_FORMATS_AND_ADAPTERS.md`, `13_ROADMAP.md`

## Artifact architecture

- Separation of authoring, execution, normalization, and export: `03_ARCHITECTURE.md`
- Native artifacts versus normalized artifacts: `03_ARCHITECTURE.md`
- Honest vector, raster, and composition classes: `02_DESIGN_PRINCIPLES.md`, `03_ARCHITECTURE.md`
- True SVG preferred for marks without misrepresenting raster output: `02_DESIGN_PRINCIPLES.md`, `05_FORMATS_AND_ADAPTERS.md`
- Capability-driven adapter contract: `03_ARCHITECTURE.md`, `05_FORMATS_AND_ADAPTERS.md`
- Worker, sandboxed-frame, and WebGL runtime hosts: `03_ARCHITECTURE.md`
- Browser-free vector path and browser capture path: `09_RENDERING_EXPORTS_AND_INSPECTION.md`

## Variant system

- Named variants: `06_DESIGN_MODULE_SPEC.md`
- Cartesian and filtered matrices: `06_DESIGN_MODULE_SPEC.md`
- Seeded procedural variants: `06_DESIGN_MODULE_SPEC.md`, `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Variant inheritance: `06_DESIGN_MODULE_SPEC.md`
- Candidate statuses: `06_DESIGN_MODULE_SPEC.md`, `08_GALLERY_AND_HUMAN_UX.md`
- Static time/frame sampling for animated designs: `05_FORMATS_AND_ADAPTERS.md`, `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`

## Design and board formats

- CSF-like default metadata plus named exports: `06_DESIGN_MODULE_SPEC.md`, `11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md`
- JSON-compatible public argument schemas rather than public Zod schemas: `04_STACK_AND_DEPENDENCIES.md`, `06_DESIGN_MODULE_SPEC.md`
- Boards distinct from designs: `02_DESIGN_PRINCIPLES.md`, `03_ARCHITECTURE.md`, `06_DESIGN_MODULE_SPEC.md`
- Board dependency DAG and cache invalidation: `03_ARCHITECTURE.md`
- Identity boards, contact sheets, app icon sheets, social cards, README graphics, mockups, and specimens: `01_PRODUCT_VISION.md`, `08_GALLERY_AND_HUMAN_UX.md`

## Gallery

- Lightning-fast Vite local gallery: `README.md`, `08_GALLERY_AND_HUMAN_UX.md`
- Responsive variant grid and live detail view: `08_GALLERY_AND_HUMAN_UX.md`
- Cached static thumbnails rather than hundreds of live runtimes: `03_ARCHITECTURE.md`, `08_GALLERY_AND_HUMAN_UX.md`
- Light, dark, transparent, warm-paper, and custom backgrounds: `08_GALLERY_AND_HUMAN_UX.md`
- Actual-size favicon and icon previews: `08_GALLERY_AND_HUMAN_UX.md`
- Pixel, bounds, safe-area, and optical overlays: `08_GALLERY_AND_HUMAN_UX.md`
- Side-by-side, onion skin, split view, and visual differences: `08_GALLERY_AND_HUMAN_UX.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Human-to-agent selectors and copyable commands: `08_GALLERY_AND_HUMAN_UX.md`

## Agent interface

- CLI as the most important interface: `07_AGENT_CLI_AND_PROTOCOL.md`
- JSON-only stdout in machine mode: `07_AGENT_CLI_AND_PROTOCOL.md`
- Meaningful exit codes and stderr diagnostics: `07_AGENT_CLI_AND_PROTOCOL.md`
- `init`, `dev`, `list`, `inspect`, `render`, `capture`, `matrix`, `board`, `diff`, `validate`, `export`, and `doctor`: `07_AGENT_CLI_AND_PROTOCOL.md`
- Stable render URLs and ephemeral server lifecycle: `07_AGENT_CLI_AND_PROTOCOL.md`
- Generated `AGENTS.md`: `AGENTS.md`, `07_AGENT_CLI_AND_PROTOCOL.md`
- Future MCP wrapper over the same service layer: `03_ARCHITECTURE.md`, `07_AGENT_CLI_AND_PROTOCOL.md`

## Rendering and screenshot extraction

- SVG output as the canonical vector artifact: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- PNG and WebP as core raster outputs: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Future AVIF, JPEG, ICO, ICNS, PDF, animation, and frame sequences: `05_FORMATS_AND_ADAPTERS.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Browser screenshots without full Playwright: `04_STACK_AND_DEPENDENCIES.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Explicit browser readiness contract: `03_ARCHITECTURE.md`, `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Element, viewport, full-page, board, transparent, and selected-frame capture: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- ICO and ICNS as dedicated multi-resolution exporters: `09_RENDERING_EXPORTS_AND_INSPECTION.md`, `14_OPEN_QUESTIONS_AND_DECISIONS.md`
- Favicon and app-icon recipes: `09_RENDERING_EXPORTS_AND_INSPECTION.md`, `15_EXAMPLE_CONFIGURATION_AND_WORKFLOW.md`

## Inspection and quality

- View box, dimensions, visual bounds, path and segment counts: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Color, gradient, mask, clip, filter, and font inventories: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Embedded raster and external-reference detection: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Empty, invisible, off-canvas, and clipped render detection: `09_RENDERING_EXPORTS_AND_INSPECTION.md`
- Small-size warnings without pretending to automate aesthetic judgment: `09_RENDERING_EXPORTS_AND_INSPECTION.md`, `14_OPEN_QUESTIONS_AND_DECISIONS.md`
- Pixel, alpha, bounds, and perceptual comparisons: `09_RENDERING_EXPORTS_AND_INSPECTION.md`

## Determinism and security

- Seed, time, frame, FPS, dimensions, DPR, fonts, assets, versions, and network recorded: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Network modes `deny`, `local`, and `allow`: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Strict Vite filesystem allowlists: `03_ARCHITECTURE.md`, `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Executable project-code trust model: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Future raw-SVG safe mode: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Browser and iframe isolation: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Resource limits and cleanup: `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`
- Reproducibility manifest: `09_RENDERING_EXPORTS_AND_INSPECTION.md`, `10_DETERMINISM_SECURITY_AND_SANDBOXING.md`

## Repository integration and packaging

- Integrated mode for JS/TS repositories: `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Capsule mode for Rust, Python, Swift, Go, and other repos: `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Monorepo mode: `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- `.motif/cache`, `.motif/output`, `.motif/screenshots`, and `.motif/tmp`: `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Optional adapter packages rather than all engines in core: `12_REPOSITORY_LAYOUT_AND_PACKAGING.md`
- Nix, Tauri, Electron, design-token, and framework integrations: `11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md`

## Roadmap and boundaries

- Contract prototype before broad adapter work: `13_ROADMAP.md`
- v0.1 complete agent-to-export loop: `13_ROADMAP.md`
- Paper.js and Satori after core: `13_ROADMAP.md`
- p5.js and Three.js after normalized artifact and browser contracts are proven: `13_ROADMAP.md`
- Storybook bridge in stages: `11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md`, `13_ROADMAP.md`
- Deferred GUI editor, collaboration, cloud, chat, Figma import, timeline, marketplace, and custom geometry engine: `13_ROADMAP.md`
