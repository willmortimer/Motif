# Motif v0.3 — Vector Workbench

v0.3 is the computational design workbench. Earlier roadmap text that called v0.3 "generative, Canvas, and WebGL" is superseded by this sprint. Those adapters remain supported; they are not the release theme.

Product sentence:

> Motif is a local-first computational design workbench for creating, reconstructing, inspecting, evaluating, and publishing code-authored visual identities and graphics.

## Decisions

See [adr/0001-react-19.md](adr/0001-react-19.md) through [adr/0006-lightweight-node.md](adr/0006-lightweight-node.md). Toolchain exceptions, if any, are recorded in adr/0007-toolchain.md during implementation.

## Out of this release

Skia or Kurbo as the default geometry backend, WASM geometry, a general CAD solver, differentiable rendering, a freehand path editor, font authoring, motion, Blender, Redis, Celery, and non-loopback exposure.

## Checklist

- [ ] React 19 and Base UI replace Preact
- [ ] SQLite migration and concurrent artifact writes
- [ ] FastAPI service used by gallery, CLI, and MCP
- [ ] Native usvg/resvg worker
- [ ] Regex SVG processing removed from production paths
- [ ] Normalization, composition, and monochrome conversion qualified
- [ ] Geometry construction and measurements
- [ ] Reference segmentation, tracing, and fitting
- [ ] Construction, Inspect, and Evaluate views
- [ ] References, Compare, and Boards share the artboard
- [ ] Identity, themes, and typography
- [ ] MCP structured and visual observations
- [ ] Real reconstruction example
- [ ] Existing adapter examples pass
- [ ] Clean-machine install documented and doctor-checked
- [ ] Docs, skills, and acceptance receipt

Baseline evidence: [../receipts/motif-v03-baseline.json](../receipts/motif-v03-baseline.json).
