# Motif

Motif is a repository-local, agent-native visual design harness for building, comparing, inspecting, and exporting brand identity assets and other code-authored graphics.

It is best understood as:

> **Storybook for brand identity and visual artifacts, designed first for coding agents and second for humans.**

You can drop Motif into almost any repository regardless of the application's primary language or framework. It provides a small, self-contained TypeScript/Vite environment where an agent can author marks, icons, lockups, identity boards, diagrams, social cards, and similar artifacts using raw SVG or higher-level graphics systems.

The core workflow is:

```text
Agent edits a design source
→ Motif renders deterministic variants
→ the gallery updates instantly
→ the agent captures or inspects specific variants
→ a human compares candidates
→ production SVG, PNG, WebP, ICO, ICNS, and other assets are exported
```

Motif is not intended to be a miniature Figma, a full vector editor, or a generic component workbench. The agent is the editor. Motif is the **authoring substrate, renderer, comparison surface, inspection system, and export pipeline**.

---

## Why this exists

Large language models can write SVG, HTML, CSS, JavaScript, and graphics-library code, but they often struggle to produce a polished visual identity in one pass. The problem is not only their ability to write paths. They usually lack:

- A coherent visual authoring environment
- Fast variant generation
- Stable visual comparison
- Deterministic screenshots
- Structured metadata about what was rendered
- Small-size previews
- Validation for vector safety and production readiness
- An easy way to preserve, reject, and promote candidates

Motif turns visual design into a fast iterative loop rather than a single prompt-to-SVG attempt.

---

## Core capabilities

### Multiple authoring methods

Motif separates the authoring method from the normalized output and export pipeline.

Initial and planned methods include:

- Raw `.svg`
- SVG strings and template functions
- SVG JSX / TSX
- SVG.js
- Paper.js
- Satori
- HTML and CSS
- p5.js
- Canvas 2D
- Three.js SVG rendering
- Three.js WebGL rendering
- `.mjs` modules
- Storybook CSF stories
- Existing Storybook instances
- Future adapters for Rough.js, Two.js, Zdog, CanvasKit, Lottie, Rive, Mermaid, Vega-Lite, and custom renderers

SVG is the preferred final representation for true vector brand assets, but Motif does not pretend that every rendering system can yield a meaningful vector artifact. Raster and composition outputs are first-class.

### Structured variants

Variants are data, not duplicated screenshots.

Motif supports:

- Named variants
- Cartesian parameter matrices
- Filtered matrices
- Seeded procedural variants
- Variant inheritance
- Curated candidates
- Featured candidates
- Rejected candidates
- Comparison sets
- Static animation-frame sampling

### Agent-first CLI

The command line is the primary product interface.

```bash
motif init
motif dev
motif list --json
motif inspect tilde-mark --schema --json
motif render tilde-mark/Signal --format svg,png,webp --json
motif capture tilde-mark/Signal --viewport 1024x1024 --json
motif matrix tilde-mark --arg strokeWidth=48,64,80,96
motif board identity-comparison
motif diff candidate-a candidate-b --json
motif export favicon
```

All agent-facing commands follow strict output rules:

- `--json` emits machine-readable JSON only on stdout.
- Diagnostics go to stderr.
- Commands return meaningful exit codes.
- Rendered artifacts include content hashes, dimensions, paths, and provenance.
- The agent never needs to discover a Vite port manually.
- Commands can start and stop an ephemeral render server automatically.

### Fast Preact/Vite gallery

Motif owns its own Vite instance rather than inheriting the host application's Vite configuration. This keeps it portable across Rust, Python, Swift, Go, Nix, JavaScript, and mixed-language repositories.

The human gallery includes:

- Responsive variant grids
- Zoom from favicon size to poster size
- Transparent, light, dark, and custom backgrounds
- Actual-size previews
- Pixel-grid overlays
- Safe-area overlays
- Side-by-side comparison
- Onion-skin overlays
- Image-difference views
- Variant pinning
- Interactive parameter controls
- SVG source inspection
- Export controls
- Contact sheets
- Identity boards
- Light and dark application mockups

Only the selected artifact needs a live renderer. Grid cards use cached static thumbnails so hundreds of variants remain fast.

### Deterministic rendering and export

Motif controls:

- Seeded randomness
- Time
- Frame number
- Canvas dimensions
- Device pixel ratio
- Font readiness
- Image decoding
- CSS animation behavior
- External network access
- Renderer versions
- Browser versions

Vector assets can be rendered and exported without opening a browser. Browser capture is reserved for DOM, CSS, WebGL, Storybook, and whole-board screenshots.

---

## Quick-start shape

### Integrated mode

For an existing JavaScript or TypeScript repository:

```text
repo/
├── package.json
├── motif.config.ts
├── designs/
│   ├── tilde-mark.design.tsx
│   └── boards/
│       └── identity-comparison.board.tsx
└── .motif/
    ├── cache/
    ├── output/
    └── screenshots/
```

```bash
pnpm add -D motif
pnpm motif init
pnpm motif dev
```

### Capsule mode

For repositories where Node tooling should remain isolated:

```text
repo/
├── motif/
│   ├── package.json
│   ├── pnpm-lock.yaml
│   ├── motif.config.ts
│   ├── designs/
│   └── boards/
├── src/
└── ...
```

```bash
pnpm --dir motif install
pnpm --dir motif motif dev
```

Motif should recommend pnpm, but must not require the host repository to use pnpm.

---

## Example design

```tsx
import {
  defineDesign,
  defineVariant,
  variantMatrix,
} from "motif";
import { svgJsx } from "motif/adapters";

const meta = defineDesign({
  id: "tilde-mark",
  title: "Tilde Mark",
  adapter: svgJsx(),

  canvas: {
    width: 1024,
    height: 1024,
  },

  args: {
    foreground: {
      type: "color",
      default: "#f5f1e8",
    },
    background: {
      type: "color",
      default: "#17283a",
    },
    accent: {
      type: "color",
      default: "#48dc87",
    },
    strokeWidth: {
      type: "number",
      default: 88,
      min: 32,
      max: 160,
      step: 4,
    },
  },

  render({ args }) {
    return (
      <svg viewBox="0 0 1024 1024">
        <rect
          width="1024"
          height="1024"
          rx="224"
          fill={args.background}
        />

        <path
          d="M180 650 C300 400 480 410 610 585 C720 730 800 610 852 382"
          fill="none"
          stroke={args.foreground}
          strokeWidth={args.strokeWidth}
          strokeLinecap="round"
        />

        <path
          d="M716 344 L850 422"
          fill="none"
          stroke={args.accent}
          strokeWidth={args.strokeWidth}
        />
      </svg>
    );
  },
});

export default meta;

export const Signal = defineVariant({
  args: {
    foreground: "#f5f1e8",
    background: "#17283a",
    accent: "#48dc87",
  },
});

export const Directory = defineVariant({
  args: {
    foreground: "#263546",
    background: "#f5f1e8",
    accent: "#1556ee",
  },
});

export const StrokeStudy = variantMatrix({
  args: {
    strokeWidth: [48, 64, 80, 96, 112, 128],
  },
});
```

---

## Initial scope

The first release should prove a complete, reliable loop:

1. Write SVG or SVG JSX.
2. Define named and generated variants.
3. See them appear instantly in a Vite gallery.
4. Render specific candidates deterministically.
5. Capture a comparison board.
6. Inspect vector and raster properties.
7. Let a human choose a candidate.
8. Export production-ready SVG, PNG, and WebP.
9. Generate favicon and app-icon packages.
10. Preserve all outputs with hashes and provenance.

The first release should not include:

- A vector GUI editor
- Drag-and-drop path editing
- Collaboration
- Cloud storage
- A built-in language-model chat
- A plugin marketplace
- Full animation timelines
- Figma import/export
- A custom path-geometry engine
- A full Storybook replacement

---

## Documentation map

- [Product Vision](01_PRODUCT_VISION.md)
- [Design Principles](02_DESIGN_PRINCIPLES.md)
- [Architecture](03_ARCHITECTURE.md)
- [Stack and Dependencies](04_STACK_AND_DEPENDENCIES.md)
- [Formats and Adapters](05_FORMATS_AND_ADAPTERS.md)
- [Design Module Specification](06_DESIGN_MODULE_SPEC.md)
- [Agent CLI and Protocol](07_AGENT_CLI_AND_PROTOCOL.md)
- [Gallery and Human UX](08_GALLERY_AND_HUMAN_UX.md)
- [Rendering, Export, and Inspection](09_RENDERING_EXPORTS_AND_INSPECTION.md)
- [Determinism, Security, and Sandboxing](10_DETERMINISM_SECURITY_AND_SANDBOXING.md)
- [Storybook and Ecosystem Integration](11_STORYBOOK_AND_ECOSYSTEM_INTEGRATION.md)
- [Repository Layout and Packaging](12_REPOSITORY_LAYOUT_AND_PACKAGING.md)
- [Roadmap](13_ROADMAP.md)
- [Open Questions and Decisions](14_OPEN_QUESTIONS_AND_DECISIONS.md)
- [Agent Instructions Template](AGENTS.md)
- [Example Configuration and Workflow](15_EXAMPLE_CONFIGURATION_AND_WORKFLOW.md)
