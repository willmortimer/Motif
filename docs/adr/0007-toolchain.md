# ADR 0007 — Toolchain modernization (catalog, Node 24, Zod 4)

## Status

Accepted for Motif v0.3 toolchain wave (F1).

## Context

Workspace packages pinned overlapping but divergent ranges for TypeScript, Vitest, Vite, Zod, React, and related tools. That drift makes upgrades noisy and invites accidental dual-version installs. The mise pin was also behind the intended Node line, and `tasks.test:pkg` reconstructed vitest argv with bash `eval`.

## Decision

- Introduce a pnpm default **catalog** in `pnpm-workspace.yaml` with `catalogMode: prefer`. Shared deps reference versions via the `catalog:` protocol.
- Catalog targets for this wave:
  - `typescript`: `^7.0.2`
  - `vite`: `^8.4.0`
  - `vitest`: `^5.1.2`
  - `@types/node`: `^24.10.1`
  - `tsx`: `^4.23.15`
  - `zod`: `^4.6.7`
  - `sharp`: `^0.35.6`
  - `puppeteer-core`: `^25.19.0`
  - `react` / `react-dom`: `^19.3.1` (only where already depended on: `@motif/adapter-react`, `examples/adapters-framework`)
  - `@types/react` / `@types/react-dom`: `^19.2.7` / `^19.3.0` (published ceilings; `19.3.1` does not exist for `@types/react-dom`)
- **mise** tools: `node = "24.22.1"`, `pnpm = "11.13.0"`, plus `python = "3.13"`, `uv = "0.11.21"`, `rust = "1.100.0"`.
- Keep `engines.node` as `>=22` where already declared; no drive-by engines rewrite.
- Hold **`@modelcontextprotocol/sdk` at `^1.12.1`**. MCP SDK v2 changes the server API and stayed deferred; **1.12.1** is the working Motif MCP server line (`@motif/mcp` talks to the loopback service without upgrading the SDK).
- Zod call sites under `packages/cli` (and zod deps under `packages/mcp`) move to Zod 4 while preserving the same MCP tool argument shapes and CLI/MCP behavior.
- Rewrite `mise` `test:pkg` to forward optional vitest args without `eval` (`mise run test:pkg -- @motif/core`).

## Consequences

- Parent orchestration must run `pnpm install` and typecheck/tests after this change; this ADR does not claim those commands were executed in the F1 worktree.
- TypeScript 7 typecheck passed after two compatibility fixes: ambient modules for `paper-jsdom` and `svgdom`, and explicit callback types in `examples/adapters-generative`. `@types/react-dom@19.3.1` is not published; the catalog uses `^19.3.0`.
- Gallery stays on Preact for this wave; React is not added to `@motif/gallery` here.
- MCP stays on SDK `^1.12.1`; a v2 migration remains out of scope for the current agent observation work.
