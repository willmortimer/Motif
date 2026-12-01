# Motif documentation map

**Product name:** Motif. Motif supersedes the earlier working name Glyphbench/Markbench.

## Start here

- [Product overview](README.md)
- [Stack and dependencies](04_STACK_AND_DEPENDENCIES.md)
- [Repository layout and packaging](12_REPOSITORY_LAYOUT_AND_PACKAGING.md)
- [Architecture](03_ARCHITECTURE.md)
- [Prior art and patterns](17_PRIOR_ART_AND_PATTERNS.md)
- [v0.1 sprint checklist](18_V0_1_SPRINT.md)
- [v0.2 sprint checklist](19_V0_2_SPRINT.md)
- [Open questions and decisions](14_OPEN_QUESTIONS_AND_DECISIONS.md)

## Locked / working decisions

From the docs pack (see [14](14_OPEN_QUESTIONS_AND_DECISIONS.md) for open items):

- **Product / package / CLI:** Motif / `motif` — `motif.config.ts`, `.motif/` outputs.
- **License:** MIT.
- **Authoring substrate, not an editor** — agents edit sources; Motif renders, compares, inspects, exports.
- **Recipes ≠ designs** — geometry stays in the design module; recipes change scale and chrome (mark, app-icon inset without baked masks, lockups).
- **Board-as-artifact** — comparison and presentation sheets are exportable boards first; interactive gallery second.
- **Gallery-without-engine** — Motif owns Vite + Preact; host engines (Three.js, SwiftUI, etc.) are never required for the lab.
- **Brand theme boards in v0.1** — Tilde-style concept sheets (mark, named swatches, monochrome, size ladder, lockup) as first-class boards driven by design palette data.
- **Theme CSS compiler deferred** — orthogonal host theme packs (scheme × mode × accent, YAML→CSS) are not Motif’s job in v0.1; gallery visual contexts remain.
- **TypeScript + Vite + Preact gallery** — portable across host languages; Motif owns its Vite instance.
- **pnpm for this repo** — recommend pnpm; do not require host projects to use it.
- **SVG preferred for vector brand assets** — raster and composition outputs remain first-class.
- **Agent-first CLI** — `--json` on stdout, diagnostics on stderr, meaningful exit codes.
- **Deterministic renders** — seed, time, frame, fonts, DPR, network policy, pinned renderer/browser where applicable.
- **Core vs optional adapters** — raw SVG / SVG string / SVG JSX / HTML-CSS / basic Canvas in core; heavy engines as optional packages.
- **Puppeteer Core first** — direct CDP later; no Safari automation promise in v0.1.
- **JSON cache index first** — SQLite when board graphs / provenance need it.
- **No cloud / no native desktop / no Figma editor** in initial scope.

v0.3 replaces the Preact gallery, the JSON cache, and the "v0.3 = generative/WebGL" roadmap label. Those decisions live in [adr/](adr/) and [20_V0_3_SPRINT.md](20_V0_3_SPRINT.md). Historical bullets above stay as the v0.1/v0.2 record.

## Spec index

| Doc | Topic |
|---|---|
| [01_PRODUCT_VISION.md](01_PRODUCT_VISION.md) | Product vision |
| [02_DESIGN_PRINCIPLES.md](02_DESIGN_PRINCIPLES.md) | Design principles |
| [03_ARCHITECTURE.md](03_ARCHITECTURE.md) | Architecture |
| [04_STACK_AND_DEPENDENCIES.md](04_STACK_AND_DEPENDENCIES.md) | Stack and dependencies |
| [05_FORMATS_AND_ADAPTERS.md](05_FORMATS_AND_ADAPTERS.md) | Formats and adapters |
| [06_DESIGN_MODULE_SPEC.md](06_DESIGN_MODULE_SPEC.md) | Design module specification |
| [07_AGENT_CLI_AND_PROTOCOL.md](07_AGENT_CLI_AND_PROTOCOL.md) | Agent CLI and protocol |
| [08_GALLERY_AND_HUMAN_UX.md](08_GALLERY_AND_HUMAN_UX.md) | Gallery and human UX |
| [09_RENDERING_EXPORTS_AND_INSPECTION.md](09_RENDERING_EXPORTS_AND_INSPECTION.md) | Rendering, exports, inspection |
| [10_DETERMINISM_SECURITY_AND_SANDBOXING.md](10_DETERMINISM_SECURITY_AND_SANDBOXING.md) | Determinism, security, sandboxing |
| [11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md](11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md) | Storybook and ecosystem |
| [12_REPOSITORY_LAYOUT_AND_PACKAGING.md](12_REPOSITORY_LAYOUT_AND_PACKAGING.md) | Repo layout and packaging |
| [13_ROADMAP.md](13_ROADMAP.md) | Roadmap |
| [14_OPEN_QUESTIONS_AND_DECISIONS.md](14_OPEN_QUESTIONS_AND_DECISIONS.md) | Open questions and decisions |
| [15_EXAMPLE_CONFIGURATION_AND_WORKFLOW.md](15_EXAMPLE_CONFIGURATION_AND_WORKFLOW.md) | Example config and workflow |
| [16_CONTEXT_TRACEABILITY.md](16_CONTEXT_TRACEABILITY.md) | Context traceability |
| [17_PRIOR_ART_AND_PATTERNS.md](17_PRIOR_ART_AND_PATTERNS.md) | Prior art and patterns |
| [18_V0_1_SPRINT.md](18_V0_1_SPRINT.md) | v0.1 sprint checklist |
| [19_V0_2_SPRINT.md](19_V0_2_SPRINT.md) | v0.2 sprint checklist |
| [20_V0_3_SPRINT.md](20_V0_3_SPRINT.md) | v0.3 vector workbench |
| [AGENTS.md](AGENTS.md) | Generated user-repo agent template |
| [MANIFEST.json](MANIFEST.json) | Docs pack manifest |
