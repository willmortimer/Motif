import { renderPaperSvg } from "@motif/adapter-paper";
import { defineDesign, defineVariant } from "motif";

/**
 * Paper.js fixture — circle mark via Paper path API.
 * Adapter id: `paper` (alias `adapter-paper`).
 */
export default defineDesign({
  id: "paper-mark",
  title: "Paper Mark",
  description: "Minimal Paper.js compound path exported as SVG.",
  tags: ["adapter", "paper", "vector"],
  adapter: "paper",
  canvas: {
    width: 128,
    height: 128,
    background: "transparent",
  },
  args: {
    fill: { type: "color", default: "#2563eb" },
  },
  render(ctx) {
    const fill = String(ctx.args.fill);
    return renderPaperSvg(
      { width: ctx.canvas.width, height: ctx.canvas.height },
      (scope) => {
        const outer = new scope.Path.Circle({
          center: [64, 64],
          radius: 48,
        });
        const inner = new scope.Path.Circle({
          center: [64, 64],
          radius: 22,
        });
        const mark = outer.subtract(inner);
        mark.fillColor = new scope.Color(fill);
        outer.remove();
        inner.remove();
      },
    );
  },
});

export const Default = defineVariant({
  id: "Default",
  title: "Default",
  status: "featured",
});
