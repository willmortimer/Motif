import { defineDesign } from "@motif/core";
import { describe, expect, it } from "vitest";

import { renderCanvas2dDesign, type Canvas2dDrawFn } from "./index.ts";

describe("@motif/adapter-canvas", () => {
  const design = defineDesign({
    id: "gradient-grid",
    title: "Gradient Grid",
    adapter: "canvas-2d",
    canvas: { width: 48, height: 48 },
    args: {
      accent: { type: "color", default: "#3366ff" },
    },
    render(ctx) {
      const accent = String(ctx.args.accent);
      return ((canvasCtx, size) => {
        const gradient = canvasCtx.createLinearGradient(0, 0, size.width, size.height);
        gradient.addColorStop(0, "#111111");
        gradient.addColorStop(1, accent);
        canvasCtx.fillStyle = gradient;
        canvasCtx.fillRect(0, 0, size.width, size.height);

        canvasCtx.strokeStyle = "rgba(255,255,255,0.35)";
        for (let index = 0; index < 4; index += 1) {
          const offset = (index + 1) * (size.width / 5);
          canvasCtx.beginPath();
          canvasCtx.moveTo(offset, 0);
          canvasCtx.lineTo(offset, size.height);
          canvasCtx.stroke();
        }
      }) satisfies Canvas2dDrawFn;
    },
  });

  it("renders deterministic PNG output", () => {
    const first = renderCanvas2dDesign({ design });
    const second = renderCanvas2dDesign({ design });

    expect(first.artifact.kind).toBe("raster");
    expect(first.artifact.hash).toBe(second.artifact.hash);
    expect(first.raster).toEqual(second.raster);
  });
});
