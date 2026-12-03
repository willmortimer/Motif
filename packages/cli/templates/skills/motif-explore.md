# motif-explore

**Mode:** exploration — widen the search space before committing.

Edit sources in the repo; use Motif to render and compare candidates. Exploration happens through variants, matrices, boards, and diffs on code-authored designs — not a drag-and-drop vector editor.

## Commands

- `motif render <selector> --json`, `motif matrix <design> --json`, `motif board <board-id> --json`
- `motif board brand-theme`, `motif board identity-comparison`, `motif board safe-area`, `motif board app-mockup` (each with documented flags + `--json`)
- `motif diff <left> <right> --json`, `motif baseline update|status --json`
- `motif dev` — gallery URL on stdout; reuses `127.0.0.1:4781` only when root + runtime match; Ctrl+C stops only the service this `dev` started

## Observations

With the loopback service running, `observe` / `observe_by_selector` support `artwork`, `actual-size`, `contours`, `construction`. `boundary-difference` and `evaluation-board` return `observation_unavailable`.

`actual-size` keeps aspect ratio, rasters at requested width, reports decoded dimensions — not a Sharp resize surrogate.

Tag exploratory work (`status:candidate`) until critique narrows the set.

Prefer local renders and receipts. Do not bulk-clone external repos or fabricate demo brands.