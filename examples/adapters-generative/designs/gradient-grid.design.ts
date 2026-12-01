import type { Canvas2dDrawFn } from "@motif/adapter-canvas";
import { defineDesign, defineVariant } from "motif";

interface GradientGridArgs {
  accent: string;
}

export default defineDesign<GradientGridArgs>({
  id: "gradient-grid",
  title: "Gradient Grid",
  description: "Canvas 2D gradient field with overlay grid lines.",
  tags: ["canvas", "generative", "fixture"],
  adapter: "canvas-2d",
  canvas: {
    width: 256,
    height: 256,
    background: "#111111",
  },
  args: {
    accent: { type: "color", default: "#3366ff" },
  },
  render(ctx) {
    const accent = String(ctx.args.accent);
    const draw: Canvas2dDrawFn = (canvasCtx, size) => {
      const gradient = canvasCtx.createLinearGradient(0, 0, size.width, size.height);
      gradient.addColorStop(0, "#111111");
      gradient.addColorStop(1, accent);
      canvasCtx.fillStyle = gradient;
      canvasCtx.fillRect(0, 0, size.width, size.height);

      canvasCtx.strokeStyle = "rgba(255,255,255,0.25)";
      canvasCtx.lineWidth = 1;
      const divisions = 6;
      for (let index = 1; index < divisions; index += 1) {
        const x = (index / divisions) * size.width;
        const y = (index / divisions) * size.height;
        canvasCtx.beginPath();
        canvasCtx.moveTo(x, 0);
        canvasCtx.lineTo(x, size.height);
        canvasCtx.stroke();
        canvasCtx.beginPath();
        canvasCtx.moveTo(0, y);
        canvasCtx.lineTo(size.width, y);
        canvasCtx.stroke();
      }
    };
    return draw;
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Blue grid",
  status: "featured",
  args: { accent: "#3366ff" },
});

export const Mint = defineVariant({
  id: "mint",
  title: "Mint grid",
  status: "candidate",
  args: { accent: "#45dfa0" },
});
