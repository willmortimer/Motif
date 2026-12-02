# Open Questions and Decisions

## v0.4 decisions

**Supported.** One contour stays a sequence of ranked span hypotheses. Relationship rows carry `adopted: false` until `study.adopt` writes an explicit destination. References use a persistent registry (`original`, `crop`, `mask`, `trace`) plus a YAML pack; studies may store `referenceId` while remaining unadopted. Optical measurements never rewrite a design argument. Optical studies render through the Node `design.render` worker and measure raster survival at 16, 24, and 32 px with modes `alpha`, `luminance`, `color-region`, and `named-component`. Compare stored artifacts by id on `compare_artifacts` and `POST /api/v1/compare/artifacts`; keep nested RGBA only on the low-level `POST /api/v1/compare` test route; MCP `evaluate` does not accept RGBA arrays. An identity visual comparison is evidence, not a regression failure. Construction undo is gallery memory. A handle exists only for a declared numeric radius parameter. Identity comparison uses two selectors already in the registered project. Wordmark edits are pair offsets, sidebearings, and a uniform weight offset. `motif discover` and `motif palette extract` are read-only; source colors stay distinct from observed PNG colors; palette adoption is a separate write; DTCG 2025.10 is an export, not a host CSS compiler. `motif-svg measure` uses Kurbo for length, nearest point, extrema, and flattening; medial-axis output is advisory only. Runtime pin **0.4.2** is read from `package.json` `motif.runtime`. `MOTIF_RUNTIME` may override it and `motif doctor` must say so. The global launcher does not fall back to a git checkout. Checkout fallback remains only for the CLI inside this repository. `motif dev` reuses a healthy service only when project root and runtime version match. Capsule init writes `motif/AGENTS.md` and skills only; it must not overwrite an existing host `AGENTS.md` or an existing scaffold target.

**v0.4.1 adoption.** The published `versions/0.4.1` tree stays as installed. Do not rewrite it.

**v0.4.2 corrective pin.** Pin **0.4.2** in the capsule `package.json`. `scripts/install-motif.sh` stages `~/.local/share/motif/versions/0.4.2` and installs `~/.local/bin/motif`. Capsule `@motif/*` imports resolve through links into that runtime. Do not require unpublished `@motif/*` dependencies in the host `package.json`. `motif dev` reuses loopback only for the same project and runtime, and stops a service it started when the gallery fails. Optical studies require `design/variant`, merge one override, and publish one contact sheet. Observations render through `design.render`. MCP `observe_by_selector` returns the PNG. GitHub Actions stays deferred until a runner label is confirmed.

**Deferred until a real branding session.** Generating brand artwork, Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** Do not add a pen tool, a model provider, Skia as the default path engine, or a long-lived raster daemon. Do not adopt medial-axis helpers into production geometry. Do not mark a grain fit accepted so a textured concept passes. Do not accept a second `projectRoot`.

## v0.3C decisions

**Supported.** A design revision hashes transitive local sources and resolved arguments, not the render profile. Render identity hashes the design revision plus profile content, font digests, and output parameters. `artifact.qualify` loads stored bytes and fails closed when a mandatory measurement is missing. `render_board`, `export_recipe`, `qualify_identity`, and `export_identity` call the service. Identity export lists the approved roles and does not stop at a favicon recipe. `motif-svg batch` is one process and no daemon. Inspection overlays use resolved geometry. The service rejects a `projectRoot` outside its allowlist. Mutations require the loopback session token. Compare preferences persist in SQLite.

**Experimental.** The three generated concepts were reconstructed with an agent in the loop. Faithful traces and regularized fits of those rasters are rejected in `fixtures/reconstruction/real/receipt.json`. Synthetic bars remain a fitter fixture, not a stand-in for that row.

**Absent.** Do not add Skia, Kurbo, differentiable rendering, a pen tool, or MCP SDK v2. Do not replace React, FastAPI, SQLite, native resvg, OpenCV, or Paper.js. Optical refinement stays out of v0.3C.

## v0.3B decisions

**Supported.** Production raster is native `motif-svg` (resvg 0.50). The Node resvg binding is opt-in. Study promote does not write a design module. Adopt requires an explicit `.design.ts` destination. Identity mark and wordmark roles are `primary`, `secondary`, `mono`, and `small`. Measurements name certainty, and a fixed sample count is never `exact`. MCP creative tools call the service.

**Superseded by v0.3C.** Board render and recipe export are service operations. Compare preferences persist. Generated concepts are in `fixtures/reconstruction/real/`.

**Absent.** Do not add Skia, Kurbo, differentiable rendering, a pen tool, or MCP SDK v2. Do not download a logo for qualification.

## Naming

**Decision:** Use **Motif** as the product, package, and CLI name.

Resolved:

- Package and bin: `motif`
- Config: `motif.config.ts`
- Local outputs: `.motif/`
- Scoped packages when published: `@motif/*`
- Historical working names Glyphbench / Markbench appear only as a footnote in [INDEX.md](INDEX.md)

## Resolved from prior art

See [17_PRIOR_ART_AND_PATTERNS.md](17_PRIOR_ART_AND_PATTERNS.md).

| Topic | Decision |
|---|---|
| **Recipes ≠ geometry** | One design module owns mark geometry; recipes/boards change scale, chrome, and presentation (mark, app-icon inset without baked masks, lockup, sheets). |
| **Lab ↔ host boundary** | Motif never writes host production assets (xcassets, site public trees, etc.) until an explicit export recipe runs. |
| **Artboard** | Boards and captures use an explicit canvas; layout pixels are not silently equated with export pixels (DPR / size policies are separate). |
| **Brand theme boards** | v0.1 includes Tilde-style concept sheets as first-class boards: mark, named swatches, monochrome, size ladder, lockup — fed by design palette roles + display names. |
| **Orthogonal theme axes** | Scheme × mode × accent (and YAML→CSS codegen) stay **host CSS** concerns. Deferred for Motif; gallery visual contexts + brand theme boards cover v0.1 identity review. |
| **Gallery-without-engine** | Owned Vite gallery; heavy consumer engines are optional and never required for the lab. |
| **Board-as-artifact** | Prefer exportable board compositions for comparison; interactive split view is secondary. |

## Core package versus adapter packages

Open question:

Which adapters should ship inside `motif`?

Current recommendation:

Core package:

- Raw SVG
- SVG strings
- SVG JSX
- HTML/CSS
- Basic Canvas

Optional official packages:

- Paper.js
- SVG.js
- Satori
- p5.js
- Three.js
- Storybook

Reason:

Keep install size controlled and avoid forcing graphics engines into every repository.

## JSX runtime

Open question:

How should SVG JSX be evaluated?

Possible approaches:

1. Preact JSX
2. Custom lightweight JSX factory
3. React-compatible automatic runtime
4. Server-side JSX serialization

Recommendation:

Use a dedicated lightweight SVG JSX runtime or Preact-compatible JSX transform that produces a serializable SVG tree without coupling authoring to the gallery.

## HTML/CSS SVG output

Open question:

When should HTML/CSS be converted to SVG rather than captured as raster?

Recommendation:

- Use Satori explicitly for SVG-oriented layout.
- Use Chromium for real browser layout.
- Do not pretend arbitrary browser DOM can be losslessly converted to vector SVG.

## Direct CDP timing

Open question:

When should Puppeteer Core be replaced or supplemented?

Recommendation:

Add direct CDP only after:

- Browser-driver interface is stable
- Readiness behavior is proven
- Screenshot needs are well understood
- Dependency reduction has measurable value

## Cache index

Open question:

Start with JSON or SQLite?

Recommendation:

Start with JSON for the earliest prototype.

Move to SQLite when board dependency graphs and provenance queries land.

## Artifact history

Open question:

Should Motif track candidate history?

Possible model:

- Source control remains primary history
- Motif stores only current cache
- Optional candidate metadata file records promotion/rejection

Recommendation:

Avoid a parallel version-control system.

Use ordinary source files for curated variants.

## Candidate status storage

Possible locations:

- Variant source metadata
- `.motif/state.json`
- Sidecar YAML/JSON
- Git notes

Recommendation:

Store durable status in source-controlled variant metadata.

Use local state only for temporary pinning and UI preferences.

## Board format

Open question:

Should boards use HTML/CSS, SVG JSX, or a dedicated layout model?

Recommendation:

Support adapter-based boards.

Provide built-in HTML/CSS templates first.

Do not create a proprietary board-layout DSL prematurely.

## Inspection heuristics

Open question:

How far should aesthetic scoring go?

Recommendation:

Motif should report measurable properties and conservative warnings.

Avoid claiming that an automated score determines whether a logo is good.

Useful heuristics:

- Stroke loss
- Closed counters
- Edge clipping
- Margin imbalance
- Transparent-area ratio
- Small-size collapse

## Font outlining

Open question:

Should final SVG exports outline text automatically?

Recommendation:

Offer explicit modes:

- Live
- Embed font
- Outline

Never outline during normal iteration by default.

## Browser support

Open question:

Which browsers should the first release drive?

Recommendation:

- Chrome
- Chromium
- Chrome for Testing
- Compatible Edge

Do not promise Safari browser automation in v0.1.

## Platform support

Initial targets:

- macOS
- Linux

Windows should work where Sharp, resvg, Vite, and Chrome discovery work, but should be tested before making strong claims.

## Security model

Open question:

How much sandboxing belongs in v0.1?

Recommendation:

v0.1:

- Localhost binding
- Strict Vite filesystem allowlist
- Explicit network policy
- Iframe/page isolation
- Project-trust documentation
- No external network in deterministic CI mode

Later:

- Safe raw-SVG mode
- Worker/process isolation
- Adapter allowlists
- Containerized rendering

## Package manager

Recommendation:

Use pnpm internally and recommend it.

Do not make it a host-project requirement.

## Python support

Open question:

Should a Python bridge be early?

Recommendation:

No.

Add it only after the normalized artifact protocol and external-process adapter API are stable.

## PDF export

Recommendation:

Defer until board and SVG export behavior are stable.

## ICO and ICNS

Recommendation:

Treat them as dedicated multi-resolution recipe exporters rather than generic format flags.

## Storybook integration

Recommendation:

Use staged support:

1. CSF-like Motif modules
2. Simple stories
3. Portable Stories
4. Existing server capture

Do not bundle all of Storybook into the default install.

## Source and generated asset locations

Recommendation:

- Source under `designs/` or project-configured roots
- Cache under `.motif/cache`
- Transient screenshots under `.motif/screenshots`
- Generated outputs under `.motif/output`
- Production destinations only through explicit recipes

## Native desktop application

Recommendation:

Do not build one initially.

The localhost Vite gallery is already instant, portable, and repository local.

A native application may make sense later for:

- Project switching
- System browser discovery
- Review workflows
- Drag-and-drop project opening

## Cloud product

Recommendation:

No cloud dependency in the core.

Potential later hosted features should remain optional.

## License

**Decision:** MIT.

Rationale: Motif is a developer tool meant for easy adoption in agent and host repositories; a permissive license fits that posture.

## Branding the broader scope

Open question:

Should positioning emphasize only marks or all visual artifacts?

Recommendation:

Initial tagline should emphasize brand identity while retaining room to expand.

Example:

> A repository-local visual design harness for marks, icons, identity systems, and code-authored graphics.
