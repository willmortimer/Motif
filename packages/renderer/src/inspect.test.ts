import { describe, expect, it } from "vitest";

import { inspectSvg } from "./inspect-svg.ts";
import { optimizeSvg } from "./optimize-svg.ts";
import { inspectRaster } from "./inspect-raster.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";

const sample = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80" viewBox="0 0 100 80">
  <!-- note -->
  <rect x="10" y="10" width="40" height="30" fill="#112233" stroke="rgb(1,2,3)"/>
  <circle cx="70" cy="40" r="12" fill="none" stroke="#ff9900"/>
  <text font-family="Inter" fill="#000">Hi</text>
  <linearGradient id="g"><stop stop-color="#abc"/></linearGradient>
</svg>`;

describe("inspectSvg", () => {
  it("reports colors, fonts, bounds, and element counts", () => {
    const report = inspectSvg(sample);
    expect(report.width).toBe(100);
    expect(report.height).toBe(80);
    expect(report.viewBox).toEqual([0, 0, 100, 80]);
    expect(report.colors).toEqual(
      expect.arrayContaining(["#112233", "#ff9900", "rgb(1,2,3)", "#abc", "#000"]),
    );
    expect(report.fonts).toContain("Inter");
    expect(report.hasText).toBe(true);
    expect(report.hasGradients).toBe(true);
    expect(report.hasScripts).toBe(false);
    expect(report.elementCounts.rect).toBe(1);
    expect(report.elementCounts.circle).toBe(1);
    expect(report.visualBounds).toEqual({
      x: 10,
      y: 10,
      width: 72,
      height: 42,
    });
  });
});

describe("optimizeSvg", () => {
  it("strips comments and scripts in production mode", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onclick="alert(1)">
      <!-- keep? -->
      <script>evil()</script>
      <rect width="10" height="10" fill="red"/>
    </svg>`;
    const clean = optimizeSvg(dirty, { mode: "production" });
    expect(clean).not.toContain("<!--");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("<rect");
  });

  it("preserves comments in editable mode", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg"><!-- note --><rect width="1" height="1"/></svg>`;
    expect(optimizeSvg(dirty, { mode: "editable" })).toContain("<!--note-->");
  });
});

describe("inspectRaster", () => {
  it("reads png dimensions and luminance", async () => {
    const png = rasterizeSvgToPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24" viewBox="0 0 32 24"><rect width="32" height="24" fill="#ffffff"/></svg>`,
      { renderer: "resvg-js" },
    );
    const report = await inspectRaster(png.data);
    expect(report.width).toBe(32);
    expect(report.height).toBe(24);
    expect(report.hasAlpha).toBe(true);
    expect(report.meanLuminance).toBeGreaterThan(0.9);
    expect(report.bytes).toBeGreaterThan(0);
  });
});
