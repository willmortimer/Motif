# ADR 0002 — FastAPI owns full-workbench persistence

## Status

Accepted for Motif v0.3.

## Context

Gallery middleware, the CLI, and MCP each execute designs on their own path. MCP imports CLI command modules. The architecture docs describe a service that the code does not yet have.

## Decision

- FastAPI, Pydantic, and Uvicorn are the full-workbench application API.
- That process owns SQLite, job orchestration, and authorization.
- It binds to loopback only. Network exposure is out of scope until authenticated project permissions exist.
- CPU-heavy imaging runs in a bounded Python worker pool, not in HTTP handlers.
- Node executes TypeScript designs, adapters, Paper.js, and SVGO.
- The native `motif-svg` executable performs usvg/resvg work.
- Chromium remains the DOM, CSS, Canvas, and WebGL capture path.
- CLI, MCP, and the gallery call the same operation contracts.
- Large binaries move by artifact id or hash, not inline JSON.

## Consequences

`packages/service` is the Node worker entry. `packages/mcp` talks to the service and does not import CLI command implementations. `motif serve`, `motif job list`, and `motif project migrate` are the new command surfaces.
