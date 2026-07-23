import { describe, expect, it } from "vitest";

import { adaptRenderOutput, resolveAdapterId } from "@motif/renderer";

import { renderSvgJs } from "./index.ts";

describe("@motif/adapter-svgjs", () => {
  it("renders a non-empty SVG document", () => {
    const svg = renderSvgJs({ width: 64, height: 64 }, (canvas) => {
      canvas.circle(40).fill("#ff6633").center(32, 32);
    });

    expect(svg.trim().startsWith("<svg")).toBe(true);
    expect(svg.length).toBeGreaterThan(32);
    expect(svg).toMatch(/circle|path/i);
  });

  it("registers as the svgjs adapter id", () => {
    expect(resolveAdapterId("svgjs")).toBe("svgjs");
    expect(resolveAdapterId("adapter-svgjs")).toBe("svgjs");
    const svg = renderSvgJs({ width: 16, height: 16 }, (canvas) => {
      canvas.rect(12, 12).fill("#111").move(2, 2);
    });
    expect(adaptRenderOutput(svg, "svgjs")).toBe(svg.trim());
  });
});
