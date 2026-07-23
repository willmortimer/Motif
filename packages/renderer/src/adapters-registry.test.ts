import { defineDesign } from "@motif/core";
import { describe, expect, it } from "vitest";

import {
  resolveAdapterId,
  resolveAdapterOutputKind,
  renderCanvas2dDesign,
  renderDesign,
  type Canvas2dDrawFn,
} from "./index.ts";

describe("adapter registry", () => {
  it("resolves generative adapter ids and output kinds", () => {
    expect(resolveAdapterId("canvas-2d")).toBe("canvas-2d");
    expect(resolveAdapterOutputKind("canvas-2d")).toBe("raster");
    expect(resolveAdapterId("p5")).toBe("p5");
    expect(resolveAdapterOutputKind("p5")).toBe("raster");
    expect(resolveAdapterId("three-svg")).toBe("three-svg");
    expect(resolveAdapterOutputKind("three-svg")).toBe("vector");
    expect(resolveAdapterId("three-webgl")).toBe("three-webgl");
    expect(resolveAdapterOutputKind("three-webgl")).toBe("raster");
    expect(resolveAdapterId("storybook-csf")).toBe("storybook-csf");
    expect(resolveAdapterOutputKind("storybook-csf")).toBe("vector");
    expect(resolveAdapterId("adapter-storybook")).toBe("storybook-csf");
  });

  it("routes canvas-2d through renderDesign", () => {
    const design = defineDesign({
      id: "registry-canvas",
      title: "Registry Canvas",
      adapter: "canvas-2d",
      canvas: { width: 16, height: 16 },
      args: {},
      render() {
        const draw: Canvas2dDrawFn = (ctx, size) => {
          ctx.fillStyle = "#ff0000";
          ctx.fillRect(0, 0, size.width, size.height);
        };
        return draw;
      },
    });

    const rendered = renderDesign({ design });
    expect(rendered.artifact.kind).toBe("raster");
    expect(rendered.raster?.byteLength).toBeGreaterThan(0);
  });

  it("directs optional adapters to their packages", () => {
    const p5Design = defineDesign({
      id: "registry-p5",
      title: "Registry p5",
      adapter: "p5",
      canvas: { width: 8, height: 8 },
      args: {},
      render() {
        return () => undefined;
      },
    });

    expect(() => renderDesign({ design: p5Design })).toThrow(
      "@motif/adapter-p5",
    );
  });
});

describe("renderCanvas2dDesign", () => {
  it("matches renderDesign for canvas-2d", () => {
    const design = defineDesign({
      id: "canvas-parity",
      title: "Canvas Parity",
      adapter: "canvas-2d",
      canvas: { width: 24, height: 24 },
      args: {},
      render() {
        const draw: Canvas2dDrawFn = (ctx, size) => {
          ctx.fillStyle = "#00ff00";
          ctx.fillRect(0, 0, size.width, size.height);
        };
        return draw;
      },
    });

    const direct = renderCanvas2dDesign({ design });
    const routed = renderDesign({ design });

    expect(direct.artifact.hash).toBe(routed.artifact.hash);
    expect(direct.raster).toEqual(routed.raster);
  });
});
