# Vector adapters (working v0)

Optional Motif packages for vector authoring. Designs set `adapter` to a short id
and return an **SVG string** from `render()`.

| Package | Adapter id | Alias |
|---|---|---|
| `@motif/adapter-paper` | `paper` | `adapter-paper` |
| `@motif/adapter-svgjs` | `svgjs` | `adapter-svgjs` |
| `@motif/adapter-satori` | `satori` | `adapter-satori` |

Ids are registered in `@motif/renderer` so `motif render` works without extra
wiring. Import the adapter package for authoring helpers (`renderPaperSvg`,
`renderSvgJs`, `renderToSvg`).

## Fixtures

See `examples/adapters-vector/`:

```bash
pnpm motif render paper-mark/Default --format svg --json --root examples/adapters-vector
pnpm motif render svgjs-mark/Default --format svg --json --root examples/adapters-vector
pnpm motif render satori-card/Default --format svg --json --root examples/adapters-vector
```
