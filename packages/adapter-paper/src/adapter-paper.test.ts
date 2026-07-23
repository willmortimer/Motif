import { describe, expect, it } from "vitest";

import { adaptRenderOutput, resolveAdapterId } from "@motif/renderer";

import { renderPaperSvg } from "./index.ts";

describe("@motif/adapter-paper", () => {
  it("renders a non-empty SVG document", () => {
    const svg = renderPaperSvg({ width: 64, height: 64 }, (scope) => {
      const path = new scope.Path.Circle({
        center: [32, 32],
        radius: 20,
      });
      path.fillColor = new scope.Color("#3366ff");
    });

    expect(svg.trim().startsWith("<svg")).toBe(true);
    expect(svg.length).toBeGreaterThan(32);
    expect(svg).toMatch(/circle|path/i);
  });

  it("registers as the paper adapter id", () => {
    expect(resolveAdapterId("paper")).toBe("paper");
    expect(resolveAdapterId("adapter-paper")).toBe("paper");
    const svg = renderPaperSvg({ width: 16, height: 16 }, (scope) => {
      new scope.Path.Rectangle({
        point: [2, 2],
        size: [12, 12],
        fillColor: "#000",
      });
    });
    expect(adaptRenderOutput(svg, "paper")).toBe(svg.trim());
  });
});
