# `@motif/adapter-paper`

Paper.js vector authoring for Motif.

- **Adapter id:** `paper`
- **Alias:** `adapter-paper`
- Designs return an **SVG string** from `render()`; use `renderPaperSvg` / `exportPaperSvg`.

```ts
import { renderPaperSvg } from "@motif/adapter-paper";

adapter: "paper",
render(ctx) {
  return renderPaperSvg({ width: 64, height: 64 }, (scope) => {
    new scope.Path.Circle({ center: [32, 32], radius: 20, fillColor: "#3366ff" });
  });
}
```
