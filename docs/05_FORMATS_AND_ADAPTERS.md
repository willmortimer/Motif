# Formats and Adapters

## Guiding rule

SVG is the preferred final output for vector identity assets, but Motif supports multiple authoring systems because raw model-generated SVG is often not sufficient for polished work.

Each authoring method should be selected for the kind of geometry, composition, texture, or effect it handles well.

## Format classes

### Source formats

- `.svg`
- `.ts`
- `.tsx`
- `.js`
- `.jsx`
- `.mjs`
- `.css`
- `.html`
- `.stories.ts`
- `.stories.tsx`
- adapter-specific project files where practical

### Normalized artifact formats

- Vector SVG
- Raster pixel buffer
- PNG
- WebP
- AVIF
- JPEG
- Hybrid composition metadata

### Production export formats

Core:

- SVG
- PNG
- WebP
- JPEG
- AVIF

Planned:

- ICO
- ICNS
- PDF
- animated WebP
- GIF
- frame sequences
- platform icon manifests

## Core adapters

### Raw SVG

Inputs:

- `.svg` files
- SVG strings
- tagged templates
- functions returning SVG

Best for:

- Existing artwork
- Simple marks
- Hand-authored path data
- Imported vector sources
- Exact production assets

Capabilities:

- True vector
- Browser-free evaluation
- Fast normalization
- Strong inspection
- Excellent exportability

### SVG JSX

Inputs:

- TSX or JSX returning an `<svg>` tree

Best for:

- Agent-authored marks
- Parameterized vector design
- Reusable geometry
- Composition
- Typed props
- Easy extraction into application components

Motif should use ordinary JSX semantics rather than invent a custom vector language.

### HTML and CSS

Inputs:

- DOM trees
- JSX
- HTML strings
- CSS modules or inline CSS

Best for:

- Identity boards
- Social cards
- README graphics
- Browser mockups
- Layout-heavy compositions
- Typography specimens
- Product screenshots

Output:

- Usually raster through browser capture
- Potential hybrid or Satori-based SVG where explicitly supported

## Official optional adapters

### SVG.js

Best for:

- Imperative vector construction
- Agent-friendly chained APIs
- Manipulating SVG DOM
- Reusable symbols and groups
- Straightforward transforms

Output:

- True SVG

### Paper.js

Best for:

- Bézier geometry
- Compound paths
- Boolean operations
- Intersections
- Curve manipulation
- Segment-level edits
- Path smoothing
- Procedural logo geometry

Output:

- True SVG when exported through Paper.js

Paper.js is particularly valuable because agents can operate on semantic path and curve APIs rather than directly rewriting long `d` strings.

### Satori

Best for:

- Layout-heavy vector cards
- Text and box composition
- JSX-like authoring
- Social images
- Documentation graphics
- Brand boards that fit Satori's CSS subset

Output:

- SVG

Limitations:

- Not a complete browser layout engine
- Supports a constrained CSS model
- Should not be treated as exact Chromium rendering
- Not the default engine for geometric marks

### p5.js

Best for:

- Procedural exploration
- Generative marks
- Motion
- Texture
- Noise fields
- Particle systems
- Interactive sketches

Output:

- Usually raster
- SVG only through compatible SVG-oriented integrations
- Static frame capture for animation-capable sketches

Required deterministic controls:

- Seed
- Time
- Frame
- Canvas size
- Pixel ratio

Live “logo lab” explorers (seed scrubbers, geometry sliders, color pickers, animation loops) are **not** mirrored in the Motif gallery. Represent the same feature set as design `args` + curated variants, bake motion with `time`/`frame`, and review stills — see `examples/generative-mark/`. Hosts keep freeform UIs optional; Motif is the agent/CI/export substrate.

### Canvas 2D

Best for:

- Lightweight custom raster effects
- Procedural textures
- Image compositing
- Libraries that draw to a canvas
- Logo-lab-style lattice draws that need stroke/line (Motif’s headless p5 runtime is intentionally minimal)

Output:

- Raster

### Three.js SVG

Best for:

- Geometric scenes
- Logo-like constructions
- Diagrams
- Maps
- Vector-compatible 3D projections
- Simple 3D-derived marks

Output:

- SVG through SVGRenderer

This is distinct from Three.js WebGL.

### Three.js WebGL

Best for:

- Shaders
- Lighting
- Materials
- Blur
- Glow
- 3D scenes
- Advanced effects
- Texture-driven designs

Output:

- Raster
- Static frames initially
- Animation export later

### Storybook

Best for:

- Existing component stories
- Branded UI components
- Application mockups
- Design-system previews
- Existing project visual states

Support stages:

1. CSF-like native Motif format
2. Direct simple-story rendering
3. Portable Stories integration
4. Capture from an existing Storybook instance

Storybook should remain optional.

## Future adapters

Potential adapters include:

### Rough.js

Hand-drawn diagrams and sketch effects.

### Two.js

2D vector scene composition and animation.

### Zdog

Pseudo-3D illustrations with a compact declarative API.

### CanvasKit

Skia-based rendering and advanced path behavior.

### Lottie

Motion graphics and exported animation assets.

### Rive

Interactive vector animation.

### Mermaid

Technical diagrams.

### Vega-Lite

Declarative data visualization.

### D3

Custom data-driven graphics.

### Graphviz

Graph and architecture diagrams.

### Python

Potential bridge for:

- Pillow
- Cairo
- Matplotlib
- data-visualization scripts
- existing scientific-art tooling

### WASM renderers

Custom Rust, C++, or other renderers compiled to WASM.

## Adapter tiers

### Tier 1: built into the core package

- Raw SVG
- SVG strings
- SVG JSX
- HTML/CSS
- Canvas

### Tier 2: official optional packages

- `@motif/adapter-svgjs` — adapter id `svgjs` (alias `adapter-svgjs`)
- `@motif/adapter-paper` — adapter id `paper` (alias `adapter-paper`)
- `@motif/adapter-satori` — adapter id `satori` (alias `adapter-satori`)
- `@motif/adapter-p5` — adapter id `p5`
- `@motif/adapter-three` — adapter ids `three-svg` / `three-webgl`
- `@motif/adapter-storybook`
- `@motif/adapter-react` — adapter id `react`
- `@motif/adapter-vue` — adapter id `vue`
- `@motif/adapter-svelte` — adapter id `svelte`
- `@motif/adapter-solid` — adapter id `solid`

Working v0 vector fixtures: `examples/adapters-vector/` (`paper-mark/Default`,
`svgjs-mark/Default`, `satori-card/Default`). Designs return SVG strings;
packages supply Paper.js / SVG.js / Satori helpers.

Framework fixtures: `examples/adapters-framework/` (`react-mark`, `vue-mark`,
`svelte-mark`, `solid-mark`) plus `motifHostPlugin` / `hostIntegration` aliases.

### Tier 3: third party

A stable adapter API should support custom engines without importing them into the core.

## Adapter capability declaration

```ts
export interface AdapterCapabilities {
  nativeOutput: "svg" | "canvas" | "dom" | "webgl";
  runtime: "worker" | "frame" | "node";
  supportsVectorExport: boolean;
  supportsTransparentBackground: boolean;
  supportsAnimation: boolean;
  supportsDeterministicTime: boolean;
  supportsDeterministicSeed: boolean;
  supportsLiveControls: boolean;
  requiresBrowser: boolean;
}
```

The gallery and CLI use these capabilities to:

- Enable valid controls
- Reject impossible export requests
- Choose the correct runtime
- Display vector-safety status
- Choose screenshot versus direct rendering
- Decide whether live interaction is possible

## File discovery

Suggested conventions:

```text
designs/**/*.design.ts
designs/**/*.design.tsx
designs/**/*.design.js
designs/**/*.design.mjs
designs/**/*.svg
boards/**/*.board.ts
boards/**/*.board.tsx
**/*.stories.ts
**/*.stories.tsx
```

The exact globs should be configurable.

## Raw SVG files as designs

A `.svg` file should become a design automatically.

Optional sidecar metadata:

```text
logo.svg
logo.motif.json
```

or:

```text
logo.svg
logo.design.ts
```

The sidecar can define:

- Title
- Tags
- Policies
- Export recipes
- Variants based on CSS variables or replacements
- Background previews

## MJS support

`.mjs` is important because it gives an agent a lightweight scripting surface without TSX or a build-heavy setup.

```js
import {
  defineDesign,
  defineVariant,
} from "motif";

export default defineDesign({
  id: "procedural-mark",
  adapter: "svg",
  canvas: {
    width: 1024,
    height: 1024,
  },
  render({ args, random }) {
    return generateSvg(args, random);
  },
});

export const Primary = defineVariant({
  args: {
    seed: 42,
  },
});
```

## Composition rules

A board can combine any normalized artifact.

Export rules:

- All children vector-safe: allow true SVG
- Some raster children: allow raster export
- Hybrid SVG: allowed only when explicitly requested
- Vector-only policy: reject embedded raster children

## Text handling

SVG and board exports should distinguish:

- Live text
- Embedded fonts
- Outlined paths
- System-font references
- Web-font references

Production recipes should let users choose:

```ts
text: {
  mode: "live" | "embed-font" | "outline";
}
```

Outlining should not be the default during iteration because it damages editability.

## Effects

SVG-native effects:

- Gradients
- Masks
- Clip paths
- Filters
- Blend modes
- Pattern fills
- Strokes
- Dash patterns
- Markers

Browser/raster effects:

- CSS filters
- Backdrop blur
- Complex blend modes
- Shaders
- Lighting
- Post-processing
- Texture overlays

Inspection should record which effects may not survive all export targets.

## Animation

Initial animation support is static sampling:

```bash
motif render animated-mark --time 1.25
motif render animated-mark --frame 48 --fps 60
```

Later:

- frame ranges
- sprite sheets
- animated WebP
- GIF
- video
- Lottie/Rive exports where the source supports them

The core artifact contract should not assume every design is static, even if v0.1 exports static frames only.
