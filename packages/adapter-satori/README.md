# `@motif/adapter-satori`

Satori layout → SVG for Motif.

- **Adapter id:** `satori`
- **Alias:** `adapter-satori`
- `renderToSvg` is **async**. Motif `design.render()` is sync, so fixtures typically top-level-await a static SVG (or cache) and return the string.
- Ships a bundled Inter Regular font under `fixtures/` (no network at render time).

```ts
import { renderToSvg } from "@motif/adapter-satori";

const svg = await renderToSvg(
  { type: "div", props: { style: { /* … */ }, children: "Hi" } },
  { width: 240, height: 120 },
);

adapter: "satori",
render() {
  return svg;
}
```
