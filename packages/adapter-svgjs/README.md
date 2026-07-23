# `@motif/adapter-svgjs`

SVG.js vector authoring for Motif (headless via svgdom).

- **Adapter id:** `svgjs`
- **Alias:** `adapter-svgjs`
- Designs return an **SVG string** from `render()`; use `renderSvgJs` / `exportSvgJs`.

```ts
import { renderSvgJs } from "@motif/adapter-svgjs";

adapter: "svgjs",
render(ctx) {
  return renderSvgJs({ width: 64, height: 64 }, (canvas) => {
    canvas.circle(40).fill("#ff6633").center(32, 32);
  });
}
```
