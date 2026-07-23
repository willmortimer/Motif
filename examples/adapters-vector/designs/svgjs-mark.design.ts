import { renderSvgJs } from "@motif/adapter-svgjs";
import { defineDesign, defineVariant } from "motif";

/**
 * SVG.js fixture — stacked rects via chained API.
 * Adapter id: `svgjs` (alias `adapter-svgjs`).
 */
export default defineDesign({
  id: "svgjs-mark",
  title: "SVG.js Mark",
  description: "Minimal SVG.js canvas exported as SVG.",
  tags: ["adapter", "svgjs", "vector"],
  adapter: "svgjs",
  canvas: {
    width: 128,
    height: 128,
    background: "transparent",
  },
  args: {
    fill: { type: "color", default: "#dc2626" },
  },
  render(ctx) {
    const fill = String(ctx.args.fill);
    return renderSvgJs(
      { width: ctx.canvas.width, height: ctx.canvas.height },
      (canvas) => {
        canvas.rect(96, 96).fill(fill).move(16, 16).radius(12);
        canvas.circle(36).fill("#ffffff").center(64, 64);
      },
    );
  },
});

export const Default = defineVariant({
  id: "Default",
  title: "Default",
  status: "featured",
});
