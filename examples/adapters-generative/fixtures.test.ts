import { renderCanvas2dDesign } from "@motif/adapter-canvas";
import { renderP5Design } from "@motif/adapter-p5";
import { isWebglAvailable, renderThreeDesign } from "@motif/adapter-three";
import { describe, expect, it } from "vitest";

import cubeGlowDesign from "./designs/cube-glow.design.ts";
import cubeMarkDesign from "./designs/cube-mark.design.ts";
import gradientGridDesign from "./designs/gradient-grid.design.ts";
import seededCirclesDesign from "./designs/seeded-circles.design.ts";

describe("adapters-generative fixtures", () => {
  it("renders the p5 seeded-circles fixture", () => {
    const rendered = renderP5Design({
      design: seededCirclesDesign,
      request: { seed: 42 },
    });

    expect(rendered.artifact.kind).toBe("raster");
    expect(rendered.artifact.mediaType).toBe("image/png");
    expect(rendered.raster?.byteLength).toBeGreaterThan(0);
  });

  it("renders the canvas-2d gradient-grid fixture", () => {
    const rendered = renderCanvas2dDesign({ design: gradientGridDesign });

    expect(rendered.artifact.kind).toBe("raster");
    expect(rendered.artifact.width).toBe(256);
    expect(rendered.raster?.[0]).toBe(0x89);
  });

  it("renders the three-svg cube-mark fixture", () => {
    const rendered = renderThreeDesign({ design: cubeMarkDesign });

    expect(rendered.artifact.kind).toBe("vector");
    expect(rendered.svg).toContain("<svg");
    expect(rendered.artifact.mediaType).toBe("image/svg+xml");
  });

  it.skipIf(!isWebglAvailable())("renders the three-webgl cube-glow fixture", () => {
    const rendered = renderThreeDesign({ design: cubeGlowDesign });

    expect(rendered.artifact.kind).toBe("raster");
    expect(rendered.artifact.mediaType).toBe("image/png");
    expect(rendered.raster?.byteLength).toBeGreaterThan(0);
  });
});
