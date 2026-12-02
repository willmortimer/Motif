# Motif

Repository-local, agent-native visual design harness for brand identity and code-authored graphics — Storybook-shaped comparison, inspection, and export, built for coding agents first and humans second.

## v0.4 capability status

v0.4 adds a creative-intelligence layer on the v0.3C service. **v0.4.1** is the adoption pin. **v0.4.2** is the current corrective pin: a complete local runtime, an explicit optical study, Color.js, real survival thickness, rendered observations, one study contact sheet, and scoped discovery. It does not add a pen tool, a model provider, or a second project root.

**Supported.** `reference.segment-fit` splits one contour into ordered spans and ranks `line`, `circular-arc`, `ellipse-arc`, `quadratic`, and `cubic` hypotheses. SciPy `least_squares` can refit concentric circles onto one shared center; **scikit-image** sits beside SciPy for raster analysis. `relationship.infer` and the study receipt store concentric, symmetry, spacing, and repetition hypotheses with `adopted: false`; `study.adopt` still requires an explicit destination. References persist as a registry (`original`, `crop`, `mask`, `trace`) plus a YAML pack; studies may store `referenceId` while `adopted` stays false. Visual comparison records mask IoU, Chamfer, Hausdorff, component and hole deltas, alpha and color difference, and SSIM. A regression comparison can fail; an identity comparison records the same change without calling it a failed regression. `compare_artifacts` and `POST /api/v1/compare/artifacts` compare stored artifact ids; nested RGBA remains only on the low-level `POST /api/v1/compare` test route. MCP `evaluate` does not accept RGBA arrays. Advisory optical measurements come from a stored PNG. An optical study renders through the Node `design.render` worker, measures raster survival at 16, 24, and 32 px, and supports analysis modes `alpha`, `luminance`, `color-region`, and `named-component`. `motif discover` and `motif palette extract` are read-only; source colors (CSS, JSON tokens, colorsets) stay distinct from observed PNG colors; adopting a palette is a separate write; DTCG 2025.10 is an export, not a host CSS compiler. `motif-svg measure` reports length, nearest point, extrema, and flattening via Kurbo; it does not replace Paper.js or `@motif/geometry`; a medial-axis helper is advisory and is not adopted. `scripts/install-motif.sh` stages runtime **0.4.2** under `~/.local/share/motif/versions/0.4.2` (`runtime.json`, `node/`, `python/.venv`, `bin/motif-svg`, `gallery/`) and installs `~/.local/bin/motif`. It does not rewrite the published 0.4.1 tree. The launcher reads `package.json` `motif.runtime`. `MOTIF_RUNTIME` may override that pin, and `motif doctor` says so. The global launcher does not fall back to a git checkout; checkout fallback remains for the CLI inside this repository. A capsule `package.json` records `{"private":true,"motif":{"runtime":"0.4.2"}}` and links `node_modules/@motif/*` at the installed runtime when a complete manifest exists. `motif init --capsule` writes `motif/AGENTS.md` and `motif/skills/` (discover, explore, reconstruct, refine, critique, wordmark, identity, publish); it does not modify a host `AGENTS.md`; integrated init skips an existing host `AGENTS.md`; init writes nothing when a scaffold target already exists. `motif dev` reuses `127.0.0.1:4781` only when the health check matches this project root and runtime version; a mismatch is an error. If gallery startup fails, it stops a service it started. An optical study sends `design/variant`, merges one `argOverrides` key onto the variant arguments, and publishes PNGs at the requested size plus one contact-sheet artifact. The gallery color lab uses Color.js. Survival reports per-component survival at 16, 24, and 32 and a skeleton thickness distribution. Observations render through `design.render`; MCP returns the PNG. Discovery is bounded by include paths, size limits, and `git check-ignore`. A reference pack fails when a listed file is missing. Two semantic reference rows may share one sha256. MCP tools include `observe`, `observe_by_selector`, `compare_artifacts`, `reference_pack`, `discover_summary`, `segment_fit`, `optical_measure`, and `optical_study`; `discover_summary` points at `motif discover --json` when no HTTP discover route is mounted; `segment_fit` accepts `referenceId` and `contourId`. The gallery construction tab can isolate or hide a node, list guides, draft numeric parameters with undo, and drag a handle for a declared `radius` parameter. The identity page shows mark, wordmark, lockup, theme, small, and mono, a 16–64 preview ladder, a client hardware-safe SVG check, and a comparison of two roles in the same project. Wordmark spacing applies a pair offset to one glyph, measures contour gaps, samples variable axes only when `fvar` exists, and aligns a lockup to cap height and ink bounds. The three textured concepts in `fixtures/reconstruction/real/` stay rejected.

**Deferred until a real branding session.** Generating brand artwork, Skia, Potrace, differentiable rendering, WASM geometry, MCP SDK v2, new GUI framework adapters, public npm publish, Nix as a required install, Docker, and a desktop wrapper.

**Absent.** A pen tool, a model provider, Skia as the default path engine, Potrace in the service path, a long-lived raster daemon, and a second project root. v0.4 does not replace React, FastAPI, SQLite, native resvg, OpenCV, or Paper.js.

## v0.3C capability status

v0.3C closes the production gaps left after v0.3B. Optical refinement and the richer geometry layer arrived in v0.4.

**Supported.** A design revision hashes the project, the design, the variant, transitive local sources, assets, resolved arguments, seed, time, and frame. A render identity hashes that revision plus the full profile, font-file hashes, and output parameters. Renaming a profile id does not keep old pixels valid. `artifact.qualify` loads stored bytes, checks the sha256, and fails when a mandatory measurement is missing. Caller-supplied symmetry or artwork claims are not evidence. `inspect` measures stored bytes. `evaluate` stays preferences, perceptual notes, and submitted critique. `board.render`, `study.render-board`, `recipe.preview`, `recipe.export`, `identity.qualify`, and `identity.export` are service operations. Identity export publishes the approved mark, wordmark, lockup, theme, and small/mono roles. Native `motif-svg` (resvg 0.50) rasters one SVG or a batch in one process, and inspection overlays use its resolved coordinates. The service is bound to its registered project and loopback host. Compare preferences persist on the service. Three generated concepts live under `fixtures/reconstruction/real/`.

**Experimental.** Regularized fitting and faithful tracing of those generated rasters follow paper grain. The adopted drawings are agent-authored parametric designs, and the traces are recorded as rejected. Perceptual checks still compare exact numbers. A board route falls back to a local render when the service is unreachable. A design with an unresolvable dynamic import is uncacheable.

**Absent.** Skia as the default path engine, Kurbo, differentiable rendering, a pen tool, new adapters, MCP SDK v2, a long-lived raster daemon, and any call from Motif to a model provider. `motif reconstruct`, `motif evaluate`, and `motif adopt` are not CLI verbs. `get_design_schema` is not an MCP tool.

## Docs

Start at **[docs/INDEX.md](docs/INDEX.md)**.

Prior-art doctrine: [docs/17_PRIOR_ART_AND_PATTERNS.md](docs/17_PRIOR_ART_AND_PATTERNS.md).  
v0.1 installable sprint checklist: [docs/18_V0_1_SPRINT.md](docs/18_V0_1_SPRINT.md).

## Develop

```bash
mise install
mise run install   # or: pnpm install
mise run check     # typecheck + test
```

Day-to-day tasks live in `mise.toml` (`mise tasks` to list):

```bash
mise run test                    # all workspace tests
mise run typecheck
mise run test:cli                # package shortcut
mise run test:pkg -- @motif/core
mise run smoke                   # pack + outside-workspace install smoke
mise run motif -- list --json --root examples/brand-identity
mise run list                    # brand-identity list --json
mise run render -- tilde-home-signal/mint
```

View examples in the Motif gallery:

```bash
mise run examples                     # list runnable example roots + ports
mise run dev --open brand-identity    # gallery + browser (:4173)
mise run dev:vector --open            # adapters-vector on :4174
mise run dev:generative               # adapters-generative on :4175
mise run view adapters-storybook
mise run view adapters-framework
mise run view generative-mark
mise run view showcase
```


Run the CLI from the repo root (same as `mise run motif -- …`):

```bash
pnpm motif list --json --root examples/brand-identity
pnpm motif dev --root examples/brand-identity --port 4173
```

## Install locally (no npm publish)

Motif is not on a public registry yet. For the **0.4.2** pin, run `scripts/install-motif.sh`. It stages `~/.local/share/motif/versions/0.4.2` and installs `~/.local/bin/motif`. A capsule `package.json` pins `"motif":{"runtime":"0.4.2"}` and does not list unpublished `@motif/*` dependencies. GitHub Actions stays deferred.

Use one of these approaches for monorepo development:

The repository root package is `motif-monorepo` (private workspace tooling). The installable aggregate package is `motif` in `packages/motif`.

### Inside this monorepo

Add the aggregate package to a workspace example or app:

```bash
pnpm add motif@workspace:*
```

Design modules and config import from `motif` (re-exports `@motif/core`). The `motif` bin delegates to `@motif/cli`.

### Pack smoke (tarball install)

Prove installability outside the workspace link graph:

```bash
pnpm smoke:pack
```

This packs `motif` and its `@motif/*` dependencies into tarballs under your system temp dir, copies them into a fresh consumer directory, installs `motif` via `file:./motif-0.0.0.tgz`, and uses `pnpm-workspace.yaml` overrides to map every `@motif/*` package to the matching local `.tgz`. It asserts the lockfile has no `workspace:` protocol, then runs `motif list --json` and `motif render tilde-home-signal/mint --format svg --json` against `examples/brand-identity`.

Packed `package.json` files still declare `workspace:*` for internal deps; overrides replace those with local tarballs at install time. A real registry publish will need bundled or version-pinned dependencies instead.

### Link a package path

From an empty project:

```bash
pnpm link /absolute/path/to/Motif/packages/motif
pnpm link /absolute/path/to/Motif/packages/cli
# …and other @motif/* packages the CLI resolves at runtime
pnpm motif init
```

For day-to-day work in this repo, prefer `workspace:*` or `pnpm motif` from the root.

### Target install UX (registry)

```bash
pnpm add -D motif
pnpm motif init
pnpm motif dev
```
