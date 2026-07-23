# Agent guide

## Source of truth

Product and architecture docs live in `docs/`. Start at [`docs/INDEX.md`](docs/INDEX.md).

Prior art: [`docs/17_PRIOR_ART_AND_PATTERNS.md`](docs/17_PRIOR_ART_AND_PATTERNS.md).  
v0.1 sprint checklist: [`docs/18_V0_1_SPRINT.md`](docs/18_V0_1_SPRINT.md).  
v0.2 sprint checklist: [`docs/19_V0_2_SPRINT.md`](docs/19_V0_2_SPRINT.md).

## Locked decisions

Summarized in [`docs/INDEX.md`](docs/INDEX.md); details in [`docs/14_OPEN_QUESTIONS_AND_DECISIONS.md`](docs/14_OPEN_QUESTIONS_AND_DECISIONS.md) and the numbered specs.

Highlights:

- Agent edits sources; Motif is substrate + render/compare/inspect/export — not a vector GUI editor.
- Product/package/CLI `motif`; `motif.config.ts`; outputs under `.motif/`; license MIT.
- Recipes ≠ designs; brand theme boards (swatches / mark / ladder / mono / lockup) in v0.1; host CSS theme compiler deferred.
- TypeScript monorepo; Vite-owned gallery (Preact); pnpm in this repo; host projects need not use pnpm.
- Agent CLI: `--json` stdout only; diagnostics on stderr; exit codes in docs/07.
- Selectors: `design/variant`, `tag:<name>`, `status:<name>` (e.g. `tag:featured`, `status:candidate`).
- Commands: `init`, `list`, `inspect`, `render`, `dev`, `board`, `capture`, `validate`, `export`, `matrix`, `diff`, `doctor`, `clean`, `graph`, `baseline`, `ci`, `mcp`.
- Deterministic renders; localhost + filesystem allowlist; no external network in deterministic CI mode by default.
- Core adapters stay light; heavy graphics engines are optional packages (`@motif/adapter-paper`, `adapter-svgjs`, `adapter-satori`, `adapter-p5`, `adapter-canvas`, `adapter-three`, `adapter-storybook`, `adapter-react`, `adapter-vue`, `adapter-svelte`, `adapter-solid`).

## Working agreements

- Prefer stack and repo shape in [`docs/04_STACK_AND_DEPENDENCIES.md`](docs/04_STACK_AND_DEPENDENCIES.md) and [`docs/12_REPOSITORY_LAYOUT_AND_PACKAGING.md`](docs/12_REPOSITORY_LAYOUT_AND_PACKAGING.md).
- Do not widen scope past stated non-goals (see product README / roadmap).
- No secrets in logs, tests, or fixtures; follow [`docs/10_DETERMINISM_SECURITY_AND_SANDBOXING.md`](docs/10_DETERMINISM_SECURITY_AND_SANDBOXING.md).
- Ask before changing public API/CLI vocabulary fixed in the specs.
- Scaffold and contracts first; do not invent product features that contradict the docs.

## Layout

```text
Motif/
├── packages/          # core, service, cli, gallery, adapters, …
├── examples/          # brand-identity, raw-svg, adapters demos, …
├── apps/docs/         # documentation site (later)
├── docs/              # product contract
├── mise.toml
├── package.json
└── pnpm-workspace.yaml
```

User-project template instructions (for `init` later): [`docs/AGENTS.md`](docs/AGENTS.md).
