# motif-svg

Native Motif SVG worker (Rust). Parses and renders SVG via **usvg** / **resvg** `0.50`. No network, N-API, or WASM.

## Build

```bash
cargo build --release -p motif-svg
```

Binary: `motif-svg`.

## Subcommands

All success payloads are JSON on **stdout** (exit `0`). Failures are JSON `{"ok":false,"error":"..."}` on stdout (exit `1`). Diagnostics must not mix with success JSON.

| Command | Description |
|---------|-------------|
| `version` | `{"name":"motif-svg","resvg":"<Cargo pin>"}` |
| `inspect <file>` | `width`, `height`, `viewBox` (`[x,y,w,h]` or `null`), `nodes`, `hasExternalRefs` |
| `resolve <file>` | Resolved-tree check: `{"ok":true}` after usvg parse |
| `resolved --file <svg>` | Resolved geometry in root user space: `ok`, `name`, `resvg`, `viewBox`, `inkBounds`, `nodes[{id,tag,anchors,extrema,bounds}]` |
| `bounds <file>` | `{"x","y","width","height"}` from tree size / layer bbox |
| `render <file> --width N --height N --output path.png` | Rasterize to exact `width×height` pixmap; `{"ok":true,"width","height","output"}` |
| `batch --jobs <file>` | Rasterize many SVGs in one process; jobs JSON `{ "items": [{ "id", "file", "width", "height", "output" }] }` → `{"ok":true,"name","resvg","count","items":[{ "id","width","height","output" }]}` |
| `geometry <file>` | Stand-in path extraction: `{"ok":true,"nodes":<path-like count>}` |

### Guards

- Before parse, a simple scan rejects `<script`, `<foreignObject`, and `on*` event-handler attributes with error `"active content"`.
- `hasExternalRefs` is true when an `href` value starts with `http:`, `https:`, `file:`, or `//` (no fetch).

### External refs

External `href` values are reported only; this worker does not fetch them.
