# Motif

Repository-local, agent-native visual design harness for brand identity and code-authored graphics — Storybook-shaped comparison, inspection, and export, built for coding agents first and humans second.

## v0.3C capability status

v0.3C closes the production gaps left after v0.3B. It does not add optical refinement or a richer geometry engine. Those stay out of this release.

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

Motif is not on a public registry yet. Use one of these approaches:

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
