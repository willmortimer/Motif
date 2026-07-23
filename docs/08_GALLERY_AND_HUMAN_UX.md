# Gallery and Human UX

## Goal

The gallery is the human-review layer and the browser-rendering surface.

It should feel like a focused design tool, not a generic component explorer or debug page.

## Core routes

```text
/
/boards
/design/<design-id>
/design/<design-id>/<variant-id>
/board/<board-id>
/render/<design-id>/<variant-id>
/compare
/exports
/settings
```

The gallery chrome uses a persistent left navigation rail (Designs, Boards, Compare). The `/render` route is minimal and stable for screenshot automation (no chrome).

## Capture automation API

The gallery page should expose a small machine API for agents and Puppeteer:

```ts
window.__motif = {
  list(): Promise<GalleryItem[]>;
  select(selector: string): Promise<void>;
  current(): GalleryItem | null;
};
```

This generalizes Plate Lab’s `__plateLab` hook. Keep the surface stable; do not require scraping DOM structure.

## Primary gallery views

### Project overview

Displays:

- Featured designs
- Recent edits
- Candidate counts
- Validation failures
- Boards
- Export recipes
- Adapter status
- Browser availability

### Design grid

Displays all variants for one design.

Capabilities:

- Responsive layout
- Sort by name, group, status, or modification
- Filter by tag and status
- Pin candidates
- Hide rejected variants
- Toggle metadata density
- Adjust preview background
- Preview at actual sizes

### Design detail

Displays:

- Live render
- Argument controls
- Dimensions
- Vector/raster status
- Visual bounds
- Color inventory
- Source path
- Validation status
- Export actions
- Provenance
- Variant navigation

### Compare mode

Capabilities:

- Two-up and four-up comparisons
- Synchronized zoom
- Shared backgrounds
- Onion-skin overlay
- Split view
- Pixel difference
- Alpha difference
- Actual-size previews
- Notes and selection state

### Board view

Displays identity sheets, brand theme sheets, and larger compositions.

**Board-as-artifact:** prefer fixed, exportable compositions for comparison and review (Tilde BrandLab style). Interactive split/onion-skin compare is available, but boards remain the primary attachable review unit for PRs and agents.

Capabilities:

- Fit-to-screen
- Actual size
- Print-safe view
- Export
- Dependency listing
- Child-artifact navigation

## Visual contexts

A design should be previewable against:

- Transparent checkerboard
- White
- Warm paper
- Dark graphite
- Arbitrary custom color
- Light application chrome
- Dark application chrome
- Device or app-icon masks

These contexts are previews, not mutations of the design.

## Actual-size previews

Default sizes for icon and mark work:

```text
16
20
24
32
48
64
128
256
512
1024
```

A mark that works at 800 pixels may fail at 16 pixels.

Actual-size rows should remain visible during comparison.

## Overlays

Useful overlays include:

- Pixel grid
- Bounding box
- Visual bounds
- Safe area
- Center lines
- Baseline
- Optical center
- App icon mask
- Favicon bounds
- Transparent margin
- Path points where adapter supports them

## Parameter controls

Controls are generated from the serializable argument schema.

Control types:

- Number sliders
- Numeric input
- Color input
- Enum selector
- Boolean toggle
- Asset picker
- Font selector
- 2D point control
- Seed input
- Time and frame scrubber

Every control change should produce a shareable URL state.

## Candidate lifecycle

Variants can be marked:

```text
exploratory
candidate
featured
rejected
final
```

The gallery should make status visible without turning it into a workflow-management product.

Suggested actions:

- Pin
- Promote
- Reject
- Restore
- Duplicate as named variant
- Copy resolved arguments
- Copy render command
- Open source file

## Performance model

The grid should not mount all live renderers.

```text
thumbnail cache
→ static image or inline SVG
→ visible card
```

The selected design receives a live runtime.

Thumbnail rendering should use:

- Intersection-based prioritization
- Small renderer pool
- Cache
- Request cancellation
- Adapter-specific concurrency
- Progressive loading

## Expensive adapters

### p5.js

Only selected or actively rendered variants should run live.

Grid cards should show static snapshots.

### Three.js

WebGL contexts are limited resources.

Use:

- strict concurrency
- renderer reuse where safe
- explicit disposal
- static thumbnail replacement
- no perpetual animation in hidden cards

### Storybook

Do not boot a complete framework runtime for every visible card.

Use cached captures or a controlled renderer pool.

## Keyboard interaction

Suggested shortcuts:

```text
j / k     previous or next variant
enter     open detail
p         pin
f         feature
r         reject
c         compare
g         open grid
b         open board picker
e         export
1-9       set preview size preset
```

## Human-to-agent handoff

The gallery should expose copyable instructions such as:

```text
motif render tilde-mark/Signal --format svg,png --json
```

and stable selectors:

```text
tilde-mark/Signal
```

A human can tell the agent:

> Refine `tilde-mark/Signal`, preserve the current curve, and generate a six-step accent-angle matrix.

## Board templates

Built-in board templates should eventually include:

- **Brand theme sheet** (v0.1) — mark, named swatches + hex, monochrome on opposite field, size ladder, optional lockup
- Identity comparison
- Contact sheet / variant matrix
- Logo lockups
- Color palette
- Typography specimen
- App icon matrix
- Favicon preview
- Social-card family
- README hero
- Application-header mockup
- Dark/light product contexts

Brand theme sheets are **boards driven by design palette data**, not a Motif CSS theme compiler. Gallery visual contexts (transparent / light / dark / custom) remain separate preview chrome.

Templates should remain ordinary board definitions that can be copied and customized.

## Design tokens

The gallery may load project color and typography tokens.

Potential sources:

- CSS variables
- JSON design tokens
- Tailwind config
- Style Dictionary outputs
- application theme modules

Token loading must remain explicit and should not require importing the host application runtime.

## Export UX

Human export actions should map directly to CLI recipes.

Examples:

- Export selected variant
- Export current comparison
- Export board
- Run favicon recipe
- Run app-icon recipe
- Copy SVG
- Save transparent PNG
- Generate WebP set

The gallery should show exact output paths.

## Error presentation

Render errors should appear inside the relevant card and detail view.

The UI should show:

- Adapter
- Source file
- Error stage
- Stack trace on demand
- Retry button
- Copyable CLI reproduction command

## Aesthetic direction

The gallery should emphasize the artifacts.

Recommended characteristics:

- Neutral surfaces
- Excellent typography
- Generous spacing
- Strong zoom behavior
- Restrained controls
- Low visual noise
- Immediate transitions
- Dark and light themes
- No unnecessary product chrome

The tool's own visual quality is part of its credibility.
