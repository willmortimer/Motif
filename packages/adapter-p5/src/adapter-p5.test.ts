import { defineDesign } from "@motif/core";
import { describe, expect, it } from "vitest";

import { renderP5Design, type P5SketchSurface } from "./index.ts";

describe("@motif/adapter-p5", () => {
  const design = defineDesign({
    id: "seeded-circles",
    title: "Seeded Circles",
    adapter: "p5",
    canvas: { width: 64, height: 64 },
    args: {
      count: { type: "number", default: 12 },
      hue: { type: "number", default: 200 },
    },
    render(ctx) {
      return (p: P5SketchSurface) => {
        p.setup = () => {
          p.colorMode(p.HSB, 360, 100, 100, 100);
        };
        p.draw = () => {
          p.background(0, 0, 12, 100);
          const count = Number(ctx.args.count);
          const hue = Number(ctx.args.hue);
          for (let index = 0; index < count; index += 1) {
            const angle = (index / count) * p.TWO_PI;
            const radius = 18 + p.random() * 6;
            const x = p.width / 2 + Math.cos(angle) * radius;
            const y = p.height / 2 + Math.sin(angle) * radius;
            p.noStroke();
            p.fill(hue, 70, 90, 90);
            p.circle(x, y, 6 + p.random() * 4);
          }
        };
      };
    },
  });

  it("renders deterministic PNG output for a fixed seed", () => {
    const first = renderP5Design({ design, request: { seed: 42 } });
    const second = renderP5Design({ design, request: { seed: 42 } });

    expect(first.artifact.kind).toBe("raster");
    expect(first.artifact.mediaType).toBe("image/png");
    expect(first.artifact.hash).toBe(second.artifact.hash);
    expect(first.raster).toEqual(second.raster);
    expect(first.raster?.[0]).toBe(0x89);
  });

  it("changes output when the seed changes", () => {
    const seeded = renderP5Design({ design, request: { seed: 1 } });
    const other = renderP5Design({ design, request: { seed: 2 } });

    expect(seeded.artifact.hash).not.toBe(other.artifact.hash);
  });
});
