# ADR 0006 — Lightweight Node execution

## Status

Accepted for Motif v0.3.

## Context

Not every invocation should start FastAPI, OpenCV, or a database. Existing projects render code-authored SVG through Node today.

## Decision

| Mode | Requirements |
|---|---|
| Lightweight rendering | Node and the SVG backend required by that design |
| Full local workbench | Node, Python, and `motif-svg` |
| Framework preview | The above, plus Chromium and the relevant adapter |
| Self-hosted workbench | Built React assets, FastAPI, workers, and a local volume |

- `motif render` without Python uses the Node renderer and writes `.motif/output`.
- Cache is reported unavailable in that mode. Lightweight mode does not open SQLite and does not keep a second business-logic implementation.
- The same render profile and operation names are used when the service is present, so artifact hashes match.
- `node-canvas` is not a dependency of `@motif/renderer`. `@motif/adapter-canvas` owns it. `p5` and `three` keep their adapter entry points and are invoked through the same operation contract.

## Consequences

`motif doctor --json` names missing optional runtimes. SVG-only users do not install the Python stack unless they want the workbench.
