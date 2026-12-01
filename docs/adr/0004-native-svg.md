# ADR 0004 — Native usvg/resvg worker

## Status

Accepted for Motif v0.3.

## Context

`@resvg/resvg-js` is still 2.6.2. Upstream usvg/resvg is 0.50.0 and separates the SVG tree from the parser. Motif's production SVG path is regex normalization plus the older Node binding.

## Decision

- Ship one native executable, `motif-svg`, with `inspect`, `resolve`, `bounds`, `render`, `geometry`, and version output.
- It links current upstream usvg and resvg. Resource access is restricted to the operation's allowlist.
- N-API, Python extension, and WASM bindings are deferred.
- `@resvg/resvg-js` stays only for regression comparison.
- Chromium remains the reference for browser DOM and CSS.
- Three representations stay distinct: the source SVG document, the resolved usvg scene, and the portable geometry model.

## Consequences

`motif doctor` reports the native worker version. Static SVG rendering in the full workbench goes through this executable.
