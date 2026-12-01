import { describe, expect, it } from "vitest";

import { buildObservations } from "@motif/inspector";

import { exportMark } from "./export.ts";
import { inspectSvg } from "./inspect-svg.ts";
import { optimizeSvg, optimizeSvgDetailed } from "./optimize-svg.ts";
import { inspectRaster } from "./inspect-raster.ts";
import { motifSvgVersion, resolveMotifSvgBinary } from "./motif-svg.ts";
import { normalizeSvg } from "./normalize.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";

const sample = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80" viewBox="0 0 100 80">
  <!-- note -->
  <rect x="10" y="10" width="40" height="30" fill="#112233" stroke="rgb(1,2,3)"/>
  <circle cx="70" cy="40" r="12" fill="none" stroke="#ff9900"/>
  <text font-family="Inter" fill="#000">Hi</text>
  <linearGradient id="g"><stop stop-color="#abc"/></linearGradient>
</svg>`;

describe("inspectSvg", () => {
  it("reports colors, fonts, bounds, and element counts from the document parser", () => {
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
    // Author geometry from named DOM attributes (not attribute-order regex):
    // rect (10,10)-(50,40) ∪ circle (58,28)-(82,52) → (10,10) size 72×42
    const authored = { x: 10, y: 10, width: 72, height: 42 };
    if (resolveMotifSvgBinary() === undefined) {
      expect(report.visualBounds).toEqual(authored);
    } else {
      expect(report.sourceVisualBounds).toEqual(authored);
      // Default 1px strokes expand the painted ink by half a pixel.
      expect(report.visualBounds).toEqual({
        x: 9.5,
        y: 9.5,
        width: 73,
        height: 43,
      });
      expect(report.inkBounds).toEqual(report.visualBounds);
    }
  });

  it("reports cubic-bow extremum measurements without fake exact samples", () => {
    // Endpoints (0,0)→(1,0); cubic bows to y≈2.25 at t=0.5 (derivative-roots).
    const bow = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">
      <path d="M0 0 C0 3 0.2 3 1 0" fill="none" stroke="#111"/>
    </svg>`;
    const obs = buildObservations(bow);
    const extrema = obs.measurements.filter((m) => m.kind === "extremum");
    expect(extrema.length).toBeGreaterThan(0);
    for (const row of extrema) {
      expect(row.method).toBe("derivative-roots");
      expect(row.method).not.toBe("sampled");
      expect(row.unit).toBe("user");
      expect(row).toHaveProperty("tolerance");
      expect(row).toHaveProperty("certainty");
      // Exact is allowed only for algebraic derivative-roots — never for sampled.
      if (row.certainty === "exact") {
        expect(row.method).toBe("derivative-roots");
      }
    }
    const maxY = Math.max(
      ...extrema.map((m) => (m.point ? m.point[1] : Number.NEGATIVE_INFINITY)),
    );
    expect(maxY).toBeCloseTo(2.25, 5);

    const length = obs.measurements.find((m) => m.name === "length");
    expect(length?.method).toBe("adaptive-integral");
    expect(length?.certainty).toBe("tolerance");
    expect(length?.tolerance).not.toBeNull();

    expect(obs.overlaySvg).toContain("<circle");
    expect(obs.overlaySvg).toContain("#dc2626");
  });

  it("prefers motif-svg resolved origin for a translated nested rect when available", () => {
    const nested = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <defs>
    <rect id="cell" width="10" height="8" fill="#111"/>
  </defs>
  <g transform="translate(40 25)">
    <use href="#cell"/>
  </g>
</svg>`;

    if (resolveMotifSvgBinary() === undefined || !motifSvgVersion().available) {
      // Binary absent: keep source-document parser result and do not fail.
      const report = inspectSvg(nested);
      expect(report.sourceVisualBounds ?? report.visualBounds).toBeDefined();
      return;
    }

    const report = inspectSvg(nested);
    expect(report.inkBounds).toEqual(
      expect.objectContaining({ x: 40, y: 25 }),
    );
    const origin =
      report.anchors?.find(
        (point) => Math.abs(point[0] - 40) < 1e-3 && Math.abs(point[1] - 25) < 1e-3,
      ) ??
      (report.nodes?.[0] &&
      Math.abs(report.nodes[0].bounds.x - 40) < 1e-3 &&
      Math.abs(report.nodes[0].bounds.y - 25) < 1e-3
        ? ([report.nodes[0].bounds.x, report.nodes[0].bounds.y] as [
            number,
            number,
          ])
        : undefined);
    expect(origin).toEqual([40, 25]);

    const obs = buildObservations(nested, {
      resolved: {
        anchors: report.anchors ?? [],
        extrema: report.extrema ?? [],
      },
    });
    const anchor = obs.measurements.find(
      (row) =>
        row.kind === "anchor" &&
        row.point !== undefined &&
        Math.abs(row.point[0] - 40) < 1e-3 &&
        Math.abs(row.point[1] - 25) < 1e-3,
    );
    expect(anchor).toBeDefined();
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

describe("recipe export profiles", () => {
  it("mark recipe optimizes SVG with the production-logo profile", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <!-- author note -->
  <rect width="100" height="100" fill="#ff0000" />
</svg>`;
    const detailed = optimizeSvgDetailed(normalizeSvg(dirty).svg, {
      profile: "production-logo",
    });
    expect(detailed.profile).toBe("production-logo");

    const exported = exportMark({ svg: dirty });
    expect(exported.svg).toBe(normalizeSvg(detailed.svg).svg);
    expect(exported.svg).not.toContain("<!--");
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
