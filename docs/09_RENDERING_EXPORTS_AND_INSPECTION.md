# Rendering, Exports, and Inspection

## Rendering paths

Motif has two primary render paths.

### Vector path

```text
design module
→ adapter
→ SVG
→ normalization
→ vector inspection
→ optional optimization
→ SVG output
→ resvg rasterization
→ raster encoding
```

### Browser path

```text
design module
→ browser render route
→ adapter runtime
→ readiness contract
→ element or viewport capture
→ raster inspection
→ encoding
```

## Why both paths are necessary

Use direct vector rendering when:

- The source is SVG
- The source can export real SVG
- Exact browser layout is not required
- Production vector output is desired

Use browser capture when:

- The source is HTML/CSS
- The source is WebGL
- The source is Storybook
- Browser fonts and layout matter
- CSS effects matter
- The output is a full board screenshot

## SVG normalization

Normalization should include:

- Namespace validation
- Width and height resolution
- View-box extraction
- Removal or preservation of editor metadata based on mode
- External-reference detection
- Embedded-raster detection
- ID collision detection
- Canonical serialization
- Content hashing
- Optional CSS inlining
- Optional font handling

Do not optimize away semantic structure by default.

## SVG modes

### Editable

Preserves:

- Groups
- IDs
- Meaningful names
- Source order
- Metadata
- Live text where requested

### Production

May:

- Remove unused definitions
- Collapse transforms
- Minify
- Simplify paths
- Strip metadata
- Inline styles

### Strict vector

Rejects:

- Embedded raster images
- External resources
- Unsupported browser-only behavior

## Raster pipeline

```text
SVG
→ resvg
→ raw RGBA or PNG
→ Sharp
→ resize and encode
→ PNG/WebP/AVIF/JPEG
```

For browser output:

```text
browser capture
→ PNG or raw image
→ Sharp
→ resize and encode
```

## Browser capture

Initial driver:

- Puppeteer Core
- Installed Chrome or Chromium
- Explicit executable override
- No bundled browser by default

Future driver:

- Direct Chrome DevTools Protocol

Capture types:

- Element
- Viewport
- Full page
- Board
- Transparent canvas
- Selected frame

## Readiness contract

The browser render page exposes:

```ts
window.__MOTIF__ = {
  ready: Promise<void>,
  metadata(): RenderMetadata
};
```

The browser driver waits for:

- Page navigation
- `__MOTIF__.ready`
- `document.fonts.ready`
- Image decoding
- Adapter completion
- A stable animation frame
- Optional network-idle state

Network idle alone is not sufficient.

## Export formats

### SVG

Primary vector output.

### PNG

Lossless raster output with alpha.

### WebP

Efficient web raster output.

### AVIF

Future high-compression raster output.

### JPEG

For photographic or opaque compositions.

### ICO

Multi-resolution Windows and web icon container.

Typical sizes:

```text
16
24
32
48
64
128
256
```

### ICNS

macOS icon container.

Should be produced through a dedicated exporter rather than a generic image conversion.

### PDF

Useful for:

- Printable brand sheets
- Vector board export
- Review documents

PDF should come after the SVG and board model stabilizes.

## Export recipes

Recipes define coherent packages. **Recipes are not designs:** mark geometry lives in the design module; recipes apply scale, chrome, and packaging policies.

### Scale honesty

Favicon, tray, app-icon, and mark exports may share one geometry module but must not pretend one bitmap size fits all. Simplify or re-chrome at the recipe layer (for example omit interior detail at favicon scale; inset the mark for app-icon without baking platform masks into the design). Brand theme **boards** present the review checklist; recipes produce the shippable files.

### Brand recipe

```ts
{
  formats: [
    {
      format: "svg",
      optimize: true
    },
    {
      format: "png",
      sizes: [256, 512, 1024]
    },
    {
      format: "webp",
      sizes: [512, 1024]
    }
  ]
}
```

### Favicon recipe

Potential outputs:

```text
favicon.svg
favicon.ico
favicon-16x16.png
favicon-32x32.png
apple-touch-icon.png
android-chrome-192x192.png
android-chrome-512x512.png
site.webmanifest
```

### Apple app icon recipe

Potential outputs:

- macOS icon set
- ICNS
- iOS AppIcon asset catalog
- visionOS-compatible assets later
- Previews under platform masks

App-icon sources should inset the mark on a full-bleed background **without** baking rounded masks into the design module. Masks belong in preview overlays and platform packaging.

### Social-card recipe

Produces multiple dimensions:

```text
1200×630
1080×1080
1080×1350
1600×900
```

## Vector inspection

Checks should include:

- Valid view box
- Valid dimensions
- Visual bounds
- Path count
- Segment count
- Fill inventory
- Stroke inventory
- Gradient inventory
- Mask use
- Clip-path use
- Filter use
- Embedded raster images
- External URLs
- Text elements
- Font references
- Duplicate IDs
- Empty groups
- Invisible elements
- Off-canvas elements
- Unsupported renderer features
- Excessive complexity

## Raster inspection

Checks should include:

- Alpha bounds
- Opaque percentage
- Transparent percentage
- Edge clipping
- Empty render
- Color count
- Dominant colors
- Target-size previews
- Perceptual hash
- Duplicate detection
- Pixel difference
- Alpha difference

## Small-size analysis

For icon and mark policies, Motif should render:

```text
16
20
24
32
48
64
```

Potential warnings:

- Thin strokes
- Closed counters
- Lost contrast
- Aliasing
- Excessive detail
- Unbalanced transparent margins
- Visually off-center mass

Some warnings will remain heuristic.

The system should report them as warnings rather than claim aesthetic certainty.

## Visual bounds

The artifact should distinguish:

- Canvas bounds
- Declared view box
- Geometric bounds
- Visible alpha bounds
- Optical center where estimated

Visual bounds are useful for:

- Alignment
- Margin analysis
- App-icon safe areas
- Comparison
- Board layout

## Color inspection

Report:

- Exact SVG colors
- Gradients
- Opacity
- Dominant raster colors
- Background
- Likely accent colors
- Contrast pairs where relevant

The system should not attempt to replace a designer's judgment with a single score.

## Comparison

Initial comparison tools:

### Pixel diff

Exact changed pixels.

### Alpha diff

Changes in coverage independent of color.

### Bounds diff

Changes to occupied geometry.

### Perceptual hash

Quick candidate similarity.

### Onion skin

Human visual overlay.

### Split view

Interactive wipe between candidates.

Later:

- SSIM
- Edge-map comparison
- Perceptual clustering
- Geometry-aware SVG comparison

## Provenance

Every artifact should include:

```ts
export interface RenderProvenance {
  motifVersion: string;
  adapterId: string;
  adapterVersion: string;
  sourceGraphHash: string;
  args: Record<string, unknown>;
  canvas: {
    width: number;
    height: number;
    pixelRatio: number;
  };
  seed: number;
  time: number;
  frame: number;
  fps: number;
  fontHashes: Record<string, string>;
  assetHashes: Record<string, string>;
  renderer?: {
    name: string;
    version: string;
  };
  browser?: {
    name: string;
    version: string;
  };
}
```

## Output layout

Suggested default:

```text
.motif/
├── output/
│   ├── tilde-mark/
│   │   ├── Signal.svg
│   │   ├── Signal.png
│   │   └── Signal.webp
│   └── recipes/
│       └── favicon/
├── screenshots/
│   ├── boards/
│   └── comparisons/
└── cache/
```

A project can configure final application destinations:

```text
public/favicon.svg
src/assets/logo.svg
macos/AppIcon.icns
ios/Assets.xcassets/AppIcon.appiconset/
```

The exporter should write atomically and report every path.

## Optimization policy

The exporter should distinguish source assets from generated outputs.

Never overwrite source files unless explicitly requested.

Optimization should be:

- Deterministic
- Reproducible
- Configurable
- Reversible by regeneration
- Visible in provenance
