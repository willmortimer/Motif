# Architecture

## Current implementation (v0.4.2)

The gallery is a React app. Creative agent tools live in `@motif/mcp` and call the HTTP service. They do not import CLI command modules. Production raster uses `native/motif-svg`. `@resvg/resvg-js` remains only for an explicit `renderer: "resvg-js"` profile. Fitting, relationship hypotheses, visual metrics, and optical studies live in the Python service. SciPy and scikit-image joint-fit and analyze rasters; SciPy still joint-fits shared circle parameters. Optical studies call the Node `design.render` worker for stops, then measure survival at 16, 24, and 32 px. The gallery does not write a design module from a draft, a handle, or an optical study.

**Supported.** Segment fit keeps mixed contours as ranked span hypotheses and may take `referenceId` and `contourId`. References persist as a registry (`original`, `crop`, `mask`, `trace`) plus a YAML pack; studies may record `referenceId` with `adopted: false`. Relationship hypotheses stay unadopted on the study receipt until `study.adopt` is given an explicit destination. Visual comparison has `purpose` `regression` or `identity`. Stored-artifact comparison uses artifact ids on `compare_artifacts` and `POST /api/v1/compare/artifacts`; nested RGBA stays on the low-level `POST /api/v1/compare` test route only. MCP `evaluate` does not accept RGBA arrays. Fidelity and comparative evaluation records use those metrics and do not call a model. Optical measurement and optical study analysis modes (`alpha`, `luminance`, `color-region`, `named-component`) are advisory. `motif discover` and palette extract are read-only CLI paths; adopting a palette is a separate write. `motif-svg measure` uses Kurbo for length, nearest point, extrema, and flattening without replacing Paper.js or `@motif/geometry`. Capsule init writes `motif/AGENTS.md` and eight skills under `motif/skills/` without touching an existing host `AGENTS.md`. Runtime **0.4.2** is a staged install (`node/`, Python, `motif-svg`, gallery, `runtime.json`) plus `~/.local/bin/motif`. The pin comes from `package.json` `motif.runtime`. `MOTIF_RUNTIME` overrides it and `motif doctor` reports that. The global launcher does not fall back to a checkout. `GET /api/v1/health` returns `projectRoot`, `runtimeVersion`, `protocolVersion`, and `instanceId`. `motif dev` reuses port 4781 only when both project and runtime match. Optical studies merge one override, require `design/variant`, and publish a contact-sheet PNG at the requested pixel size. Observations use the same Node render path. Discovery is bounded and reference packs fail closed. Semantic reference rows may share a sha256 (migration 008). Construction drafts and radius handles update render arguments in gallery memory. The identity workspace covers the approved roles, the 16–64 ladder, a client hardware-safe SVG check, and a same-project role comparison. Wordmark spacing is numeric: pair offsets, sidebearings, a uniform weight offset, and axis samples from `fvar`. Textured reconstruction concepts remain rejected.

**Deferred until a real branding session.** Generating brand artwork, Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** A pen tool, free path editing, a model provider, Skia as the default path engine, an adopted medial-axis helper, and a long-lived raster daemon. The registered-project allowlist is unchanged.

## Previous implementation (v0.3C)

The gallery is a React app. Creative agent tools live in `@motif/mcp` and call the HTTP service. They do not import CLI command modules. Production raster uses `native/motif-svg`. `@resvg/resvg-js` remains only for an explicit `renderer: "resvg-js"` profile.

**Supported.** Design revision and render identity are separate hashes. The design revision covers transitive local sources and does not hash a profile. Render identity covers the full profile content, font digests, and output parameters. `artifact.qualify` reads the object store. Board render, recipe preview and export, and identity qualify and export are service operations with published artifacts. `motif-svg batch` rasters many SVGs in one process. Inspection overlays prefer usvg-resolved anchors, extrema, and ink bounds; the source document remains available. The service accepts one registered project root plus an explicit filesystem allowlist, requires a loopback host, bounds body size, and requires the session token for mutations. Cancellation still cannot leave a successful receipt. Compare preferences are rows in the service database.

**Experimental.** On the three generated concepts, segmentation finds the mark, and both the faithful trace and the regularized fit follow paper grain. Those automatic results are rejected in `fixtures/reconstruction/real/receipt.json`. The adopted files are agent-authored designs. Synthetic fixtures, including the two-bar mark, remain the fitter's regression set.

**Absent.** Replacing Paper.js, adding Skia, Kurbo, or differentiable rendering, a long-lived `motif-svg` daemon, and calling a model provider from Motif.

## System overview

Motif is organized around four independent concerns:

1. **Authoring**
2. **Execution**
3. **Normalization**
4. **Export and presentation**

The top-level pipeline is:

```text
Design source
    ↓
Authoring adapter
    ↓
Native artifact
    ↓
Normalized artifact
    ↓
Inspection + cache + composition
    ↓
Gallery + screenshots + production exports
```

This lets the project support many graphics libraries without coupling every downstream subsystem to those libraries.

---

## Major subsystems

```text
┌──────────────────────────────────────────────────────────┐
│                     Motif CLI                       │
├──────────────────────────────────────────────────────────┤
│ Project discovery │ command service │ JSON protocol      │
├──────────────────────────────────────────────────────────┤
│ Design registry   │ variant engine  │ board graph        │
├──────────────────────────────────────────────────────────┤
│ Adapter registry  │ render planner  │ runtime hosts      │
├──────────────────────────────────────────────────────────┤
│ Normalizer        │ inspector       │ cache              │
├──────────────────────────────────────────────────────────┤
│ Exporter          │ browser driver  │ Vite gallery       │
└──────────────────────────────────────────────────────────┘
```

## Core entities

### Project

A Motif project defines:

- Project root
- Design roots
- Board roots
- Assets
- Fonts
- Adapters
- Export recipes
- Validation policies
- Gallery options
- Cache behavior
- Browser policy
- Security policy

### Design

A design is a renderable visual artifact definition.

It contains:

- Stable ID
- Title and description
- Adapter
- Canvas
- Argument schema
- Render function or source reference
- Named variants
- Generated variants
- Policies
- Export defaults

### Variant

A variant is a resolved design configuration.

```ts
export interface DesignVariant {
  id: string;
  title?: string;
  group?: string;
  tags?: string[];
  status?: "exploratory" | "candidate" | "featured" | "rejected" | "final";
  args: Record<string, string | number | boolean | null>;
  seed?: number;
  time?: number;
  frame?: number;
}
```

### Board

A board composes one or more normalized artifacts.

Examples:

- Identity comparisons
- App icon sheets
- Brand guidelines
- Social-card families
- Product mockups
- Contact sheets
- Typography specimens

A board must depend on artifacts by stable design and variant IDs rather than importing arbitrary renderer internals.

### Export recipe

An export recipe describes a production output package.

Examples:

- Brand SVG + PNG + WebP bundle
- Favicon package
- macOS app icon set
- iOS app icon set
- Android icon set
- Social-card matrix
- README image bundle

### Policy

A policy validates an artifact for a specific use.

Examples:

- Logo must be true vector
- Favicon must be square
- App icon must respect safe areas
- Board may contain raster images
- External network references are forbidden

---

## Adapter contract

Adapters convert a design definition into a native artifact.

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

export interface AuthoringAdapter<
  TDefinition = unknown,
  TSession = unknown,
> {
  readonly id: string;
  readonly version: string;
  readonly capabilities: AdapterCapabilities;

  createSession(
    definition: TDefinition,
    context: AdapterContext,
  ): Promise<TSession>;

  render(
    session: TSession,
    request: RenderRequest,
  ): Promise<NativeArtifact>;

  dispose(session: TSession): Promise<void>;
}
```

The adapter must report capabilities honestly.

A WebGL adapter cannot claim vector export merely because its raster output can be embedded in an SVG wrapper.

---

## Native artifacts

```ts
export type NativeArtifact =
  | {
      kind: "svg";
      width: number;
      height: number;
      source: string;
    }
  | {
      kind: "canvas";
      width: number;
      height: number;
      canvas: HTMLCanvasElement | OffscreenCanvas;
    }
  | {
      kind: "dom";
      width: number;
      height: number;
      root: HTMLElement;
    }
  | {
      kind: "webgl";
      width: number;
      height: number;
      canvas: HTMLCanvasElement;
    };
```

Native artifacts are adapter-specific and short-lived.

---

## Normalized artifacts

Everything downstream consumes normalized artifacts.

```ts
export type RenderedArtifact =
  | VectorArtifact
  | RasterArtifact;

export interface VectorArtifact {
  kind: "vector";
  mediaType: "image/svg+xml";
  width: number;
  height: number;
  viewBox: [number, number, number, number];
  svg: string;
  inspection: VectorInspection;
  provenance: RenderProvenance;
}

export interface RasterArtifact {
  kind: "raster";
  mediaType:
    | "image/png"
    | "image/webp"
    | "image/avif"
    | "image/jpeg";
  width: number;
  height: number;
  pixelRatio: number;
  data: Uint8Array;
  inspection: RasterInspection;
  provenance: RenderProvenance;
}
```

The normalizer is responsible for:

- Canonical dimensions
- View-box extraction
- Color-space normalization
- Embedded-resource handling
- Metadata extraction
- Raster snapshotting when required
- Provenance attachment
- Content hashing

---

## Artifact classes

Motif recognizes three conceptual classes:

### Vector

Real SVG geometry and definitions.

Sources include:

- Raw SVG
- SVG JSX
- SVG.js
- Paper.js
- Satori
- Three.js SVGRenderer
- Some p5 SVG integrations

### Raster

Pixels rather than editable vector geometry.

Sources include:

- Canvas 2D
- p5.js canvas
- Three.js WebGL
- Shader systems
- Browser screenshots
- Texture-heavy compositions

### Composition

A board or artifact containing vector and raster children.

Composition export modes:

- True SVG when all children are vector-safe
- Hybrid SVG when raster children are embedded intentionally
- PNG/WebP/AVIF when rasterization is expected

---

## Render planning

The render planner decides:

- Which adapter to use
- Which runtime host is required
- Whether a browser is necessary
- Whether a cache hit exists
- Which intermediate outputs are needed
- Which policies apply
- Which export pipeline is appropriate

Example:

```text
Request: tilde-mark/Signal → PNG
Source: SVG JSX
Plan:
  1. evaluate SVG JSX
  2. normalize SVG
  3. inspect vector
  4. rasterize through resvg
  5. encode PNG
  6. cache all reusable stages
```

Example:

```text
Request: hero-scene/Glow → WebP
Source: Three.js WebGL
Plan:
  1. start browser render route
  2. set seed, time, DPR, viewport
  3. wait for readiness
  4. capture canvas
  5. inspect raster
  6. encode WebP
```

---

## Runtime hosts

### Pure worker host

Suitable for:

- Raw SVG strings
- SVG templates
- Pure JSX-to-SVG
- Some Satori use
- Pure geometry generation

Characteristics:

- Fast
- Deterministic
- Browser-free
- Easy to cache
- Strong isolation potential

### Sandboxed frame host

Suitable for:

- SVG.js
- Paper.js
- HTML/CSS
- DOM-dependent libraries
- Storybook rendering
- Interactive controls

Characteristics:

- Browser DOM
- Isolated iframe
- RPC bridge
- Explicit readiness
- Restricted network policy

### WebGL host

Suitable for:

- Three.js WebGL
- p5 WebGL
- Shader renderers
- Future GPU effects

Characteristics:

- Dedicated canvas
- Limited concurrency
- Explicit disposal
- Static snapshot for gallery thumbnails
- Optional time/frame control

---

## Vite server architecture

Motif owns its Vite server.

```ts
const server = await createServer({
  configFile: false,
  root: internalGalleryRoot,

  server: {
    host: "127.0.0.1",
    fs: {
      strict: true,
      allow: [
        internalGalleryRoot,
        projectDesignRoot,
      ],
    },
  },

  plugins: [
    motifProjectPlugin({
      projectRoot,
      designRoot,
    }),
  ],
});
```

The host repository's Vite configuration is not loaded by default.

The project plugin exposes virtual modules:

```text
virtual:motif/config
virtual:motif/manifest
virtual:motif/design/<id>
virtual:motif/board/<id>
```

The manifest includes:

- Design IDs
- File paths
- Adapter IDs
- Variant summaries
- Board IDs
- Schema metadata
- Dependency relationships

HMR emits custom invalidation events so the gallery can refresh only affected designs and boards.

---

## Gallery rendering strategy

The gallery must not mount hundreds of expensive live runtimes.

```text
Visible card
→ thumbnail request
→ renderer pool
→ normalized artifact
→ cached SVG or WebP thumbnail
→ static card
```

Only the active detail view receives a live renderer and interactive controls.

This is especially important for:

- p5.js
- Paper.js
- Three.js
- Storybook
- WebGL
- animation-capable designs

---

## Browser abstraction

Puppeteer must remain behind a small interface.

```ts
export interface BrowserDriver {
  launch(options: BrowserLaunchOptions): Promise<BrowserSession>;
}

export interface BrowserSession {
  renderPage(request: PageRenderRequest): Promise<PageRenderResult>;

  captureElement(
    request: ElementCaptureRequest,
  ): Promise<Uint8Array>;

  close(): Promise<void>;
}
```

Initial implementation:

```text
PuppeteerBrowserDriver
```

Later implementation:

```text
DirectCdpBrowserDriver
```

The render page exposes:

```ts
declare global {
  interface Window {
    __MOTIF__: {
      ready: Promise<void>;
      metadata(): RenderMetadata;
    };
  }
}
```

The browser driver waits for:

- Page navigation
- Motif readiness
- Fonts
- Images
- Adapter-specific completion
- Stable animation state

---

## Board dependency graph

Boards depend on normalized artifacts.

```text
identity-comparison
├── home-signal/Primary
├── home-signal/Connected
├── home-directory/Primary
└── home-directory/Connected
```

Benefits:

- Precise invalidation
- Reusable artifacts
- Cross-adapter composition
- Cached child renders
- Clear provenance
- Parallel rendering

Boards should be resolved as a DAG and reject cycles.

---

## Cache architecture

A render cache key should include:

```text
Motif version
Adapter ID and version
Entry module graph hash
Resolved arguments
Canvas dimensions
Device pixel ratio
Seed
Time
Frame
Background
Font hashes
Asset hashes
Renderer version
Browser version when applicable
Export format and options
Policy version
```

Suggested layout:

```text
.motif/
├── cache/
│   ├── objects/
│   └── index.sqlite
├── output/
├── screenshots/
└── tmp/
```

Initial implementation can use a JSON index.

SQLite becomes useful once the system needs:

- Dependency edges
- Board invalidation
- Artifact lookups
- LRU metadata
- Provenance queries
- Variant history

Binary objects remain content addressed.

---

## Service layering

The CLI, gallery, and MCP server use the same Motif service for creative operations. Lightweight `motif render` stays in process and records the backend that ran.

```text
CLI
Gallery
MCP
Editor extension
Native app
      ↓
Motif service API
      ↓
Project / render / inspect / export services
```

Do not implement behavior separately in the CLI and browser.

---

## Suggested internal packages

```text
packages/
├── core/
├── cli/
├── project/
├── service/
├── vite-plugin/
├── gallery/
├── renderer/
├── browser-driver/
├── exporter/
├── inspector/
├── cache/
├── adapter-svg/
├── adapter-svgjs/
├── adapter-paper/
├── adapter-satori/
├── adapter-p5/
├── adapter-three/
└── adapter-storybook/
```

Not all packages should be published immediately.

The first public surface can remain:

```text
motif
@motif/adapter-paper
@motif/adapter-p5
@motif/adapter-three
```

---

## Architectural invariant

A new adapter should be addable without changing:

- The gallery data model
- The board model
- The CLI protocol
- The cache format
- The inspector interface
- The export-recipe model

If a new adapter forces broad downstream changes, the normalization boundary is too weak.
