# Design Principles

## 1. Agent first, human visible

The CLI and programmatic protocol are the primary interface.

The gallery exists to:

- Give humans a beautiful review surface
- Give agents stable render routes
- Make comparison fast
- Expose structured controls and metadata
- Provide visual evidence during iteration

A feature that only works through manual clicking is incomplete.

## 2. Repository local

Motif should live beside the code and assets it produces.

Benefits:

- Source control
- Reproducible rendering
- Stable asset paths
- Agent access
- Project-specific fonts and tokens
- No mandatory cloud service
- No external design-file handoff

The output must remain useful when Motif is removed.

## 3. Stack independent

Motif should not inherit assumptions from the host application's runtime.

It should:

- Own its Vite instance
- Ship its own Preact gallery
- Use explicit filesystem allowlists
- Avoid importing the host application's Vite config
- Support integrated and capsule modes
- Avoid requiring the host package manager
- Keep generated state under `.motif/`

## 4. Vector preferred, not vector dishonest

True brand marks should normally end as SVG.

However:

- p5.js canvas output is raster
- WebGL output is raster
- HTML/CSS screenshots are raster
- Some compositions are hybrid
- An SVG containing an embedded PNG is not equivalent to a true vector mark

Motif must represent artifact capabilities honestly.

## 5. Authoring systems are adapters

Raw SVG, Paper.js, Satori, p5.js, Three.js, HTML/CSS, and Storybook are not separate products.

They are authoring adapters that produce native artifacts.

The core owns:

- Discovery
- Schemas
- Variants
- Rendering requests
- Determinism
- Normalization
- Caching
- Inspection
- Composition
- Export
- CLI behavior

## 6. Determinism is a feature

The same render request should produce the same result when its inputs have not changed.

Every relevant input should be explicit or recorded:

- Tool version
- Adapter version
- Source graph
- Arguments
- Canvas dimensions
- Device pixel ratio
- Seed
- Time
- Frame
- Fonts
- Assets
- Browser version
- Renderer version
- Network policy

## 7. Variants are structured data

Do not model a variant as merely "a screenshot with a title."

A variant should have:

- Stable ID
- Arguments
- Group
- Tags
- Status
- Seed
- Optional time/frame
- Provenance
- Content hash
- Validation result

Variant generation should support both exploration and curation.

## 8. Boards are not designs

A mark and an identity-comparison sheet are different abstraction levels.

A design produces an artifact.

A board composes normalized artifacts and presents them in a larger context.

Boards should have an explicit dependency graph so caching and invalidation remain correct.

## 9. Separate artifact rendering from browser capture

For SVG:

```text
design module
→ SVG
→ normalize
→ inspect
→ optimize
→ resvg
→ PNG/WebP/etc.
```

For DOM, Storybook, CSS, and WebGL:

```text
design module
→ browser render route
→ readiness contract
→ viewport or element capture
→ inspect
→ encode
```

Do not open Chromium merely to convert a known SVG to PNG.

## 10. Do not invent a fake browser

Avoiding full Playwright is good.

Avoiding a browser for browser-native layout is not.

HTML/CSS, web fonts, WebGL, and Storybook should be rendered by an actual browser. The goal is to avoid unnecessary browser downloads and heavy test-framework dependencies, not to reimplement layout.

## 11. Normalized artifacts are the architectural center

After normalization, the gallery, cache, boards, inspector, and exporter should not care which authoring library produced the result.

This boundary protects the project from adapter sprawl.

## 12. JSON protocols over terminal scraping

Agent commands should expose stable structured responses.

`--json` must never mix human prose into stdout.

This allows:

- Coding-agent integration
- MCP wrappers
- CI
- Editor extensions
- Future native clients
- Shell composition

## 13. Progressive complexity

The initial product should feel excellent for SVG, SVG JSX, variants, galleries, capture, and export before supporting every graphics engine.

Adapters should be added only after the artifact contract is stable.

## 14. Production output over demo output

The final asset pipeline should care about:

- Correct view boxes
- Transparent backgrounds
- Small-size legibility
- Embedded raster detection
- External references
- Text and font handling
- Color inventory
- ICO/ICNS packaging
- App-icon safe areas
- Browser and application consumption

## 15. The gallery should feel designed

This is a visual-design tool. Its own UI cannot feel like an internal debugging dashboard.

It should be:

- Immediate
- Quiet
- High-density without being cramped
- Keyboard accessible
- Strong at comparison
- Beautiful enough to present work directly
- Fast with hundreds of candidates

## 16. No hidden cloud dependency

A hosted service may eventually provide sharing, team review, or remote rendering, but the local workflow must remain complete.

## 17. No forced proprietary format

Design definitions can use Motif helpers, but the rendered artifacts and source code should remain ordinary project files.

## 18. Security follows capability

Adapters that execute arbitrary JavaScript or load browser content need stricter isolation than pure SVG-string functions.

The system should make capability and trust levels explicit rather than treating all renderers identically.
