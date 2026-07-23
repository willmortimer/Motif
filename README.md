# Motif

Repository-local, agent-native visual design harness for brand identity and code-authored graphics — Storybook-shaped comparison, inspection, and export, built for coding agents first and humans second.

## Docs

Start at **[docs/INDEX.md](docs/INDEX.md)**.

Prior-art doctrine: [docs/17_PRIOR_ART_AND_PATTERNS.md](docs/17_PRIOR_ART_AND_PATTERNS.md).  
v0.1 installable sprint checklist: [docs/18_V0_1_SPRINT.md](docs/18_V0_1_SPRINT.md).

## Develop

```bash
mise install
pnpm install
pnpm test
```

Run the CLI from the repo root:

```bash
pnpm motif list --json --root examples/brand-identity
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
