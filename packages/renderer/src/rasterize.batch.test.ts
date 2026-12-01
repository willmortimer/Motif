import { afterEach, describe, expect, it } from "vitest";

import {
  motifSvgVersion,
  motifSvgVersionProbeCount,
  resetMotifSvgVersionCache,
  resolveMotifSvgBinary,
} from "./motif-svg.ts";
import { rasterizeSvgsToPng } from "./rasterize.ts";

afterEach(() => {
  resetMotifSvgVersionCache();
});

describe("rasterizeSvgsToPng", () => {
  const tiny = (fill: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="${fill}"/></svg>`;

  it("returns three PNG byte arrays and does not spawn version once per image when cache is warm", () => {
    if (resolveMotifSvgBinary() === undefined) {
      return;
    }

    resetMotifSvgVersionCache();
    const version = motifSvgVersion();
    expect(version.available).toBe(true);
    expect(version.resvg?.length).toBeGreaterThan(0);
    expect(motifSvgVersionProbeCount()).toBe(1);

    const results = rasterizeSvgsToPng([
      tiny("#ff0000"),
      tiny("#00ff00"),
      tiny("#0000ff"),
    ]);

    expect(results).toHaveLength(3);
    for (const png of results) {
      expect(png.format).toBe("png");
      expect(png.renderer).toBe("motif-svg");
      expect(png.rendererVersion).toBe(version.resvg);
      expect(png.data.byteLength).toBeGreaterThan(0);
      expect(png.data[0]).toBe(0x89);
      expect(png.data[1]).toBe(0x50);
      expect(png.data[2]).toBe(0x4e);
      expect(png.data[3]).toBe(0x47);
    }
    expect(motifSvgVersionProbeCount()).toBe(1);
  });
});
