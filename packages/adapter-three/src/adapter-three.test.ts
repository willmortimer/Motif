import { defineDesign } from "@motif/core";
import { describe, expect, it } from "vitest";

import {
  defaultCubeScene,
  defaultCubeWebglScene,
  isWebglAvailable,
  renderThreeDesign,
  type ThreeSvgSceneFn,
  type ThreeWebglSceneFn,
} from "./index.ts";

describe("@motif/adapter-three svg", () => {
  const design = defineDesign({
    id: "cube-mark",
    title: "Cube Mark",
    adapter: "three-svg",
    canvas: { width: 128, height: 128 },
    args: {
      hue: { type: "number", default: 210 },
    },
    render(ctx) {
      const hue = Number(ctx.args.hue);
      return (({ scene }) => {
        defaultCubeScene({ scene, hue });
      }) satisfies ThreeSvgSceneFn;
    },
  });

  it("renders deterministic SVG output", () => {
    const first = renderThreeDesign({ design, request: { seed: 7 } });
    const second = renderThreeDesign({ design, request: { seed: 7 } });

    expect(first.artifact.kind).toBe("vector");
    expect(first.svg).toBeDefined();
    expect(first.artifact.hash).toBe(second.artifact.hash);
    expect(first.svg).toBe(second.svg);
    expect(first.svg).toContain("<svg");
  });
});

describe("@motif/adapter-three webgl", () => {
  const design = defineDesign({
    id: "cube-glow",
    title: "Cube Glow",
    adapter: "three-webgl",
    canvas: { width: 64, height: 64 },
    args: {
      hue: { type: "number", default: 42 },
    },
    render(ctx) {
      const hue = Number(ctx.args.hue);
      return (({ scene }) => {
        defaultCubeWebglScene({ scene, hue });
      }) satisfies ThreeWebglSceneFn;
    },
  });

  it.skipIf(!isWebglAvailable())("renders deterministic PNG output", () => {
    const first = renderThreeDesign({ design, request: { seed: 3 } });
    const second = renderThreeDesign({ design, request: { seed: 3 } });

    expect(first.artifact.kind).toBe("raster");
    expect(first.artifact.mediaType).toBe("image/png");
    expect(first.artifact.hash).toBe(second.artifact.hash);
    expect(first.raster).toEqual(second.raster);
  });
});
