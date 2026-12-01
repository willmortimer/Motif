import { describe, expect, it } from "vitest";

import { defineDesign } from "@motif/core";

import {
  diffPngImages,
  diffSvgBounds,
  encodePngToAvif,
  encodePngToJpeg,
  encodePngToWebp,
  normalizeSvg,
  rasterizeSvgToPng,
  renderDesign,
  resolveMotifSvgBinary,
} from "./index.ts";

describe("normalizeSvg", () => {
  it("ensures xmlns and returns stable dimensions + hash", () => {
    const input = `<svg width="120" height="80" viewBox="0 0 120 80">
  <rect width="120" height="80" fill="#111" />
</svg>`;

    const first = normalizeSvg(input);
    const second = normalizeSvg(input);

    expect(first.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(first.width).toBe(120);
    expect(first.height).toBe(80);
    expect(first.viewBox).toEqual([0, 0, 120, 80]);
    expect(first.hash).toBe(second.hash);
    expect(first.svg).toBe(second.svg);
  });
});

describe("renderDesign golden", () => {
  const design = defineDesign({
    id: "golden-mark",
    title: "Golden Mark",
    adapter: "svg-jsx",
    canvas: { width: 64, height: 64 },
    args: {
      fill: { type: "color", default: "#3366ff" },
      radius: { type: "number", default: 24 },
    },
    render(ctx) {
      const fill = String(ctx.args.fill);
      const radius = Number(ctx.args.radius);
      const center = ctx.random() * 0 + 32;

      return {
        type: "svg",
        props: {
          width: 64,
          height: 64,
          viewBox: "0 0 64 64",
          xmlns: "http://www.w3.org/2000/svg",
        },
        children: {
          type: "circle",
          props: {
            cx: center,
            cy: center,
            r: radius,
            fill,
          },
        },
      };
    },
  });

  it("renders identical SVG and hash across two runs", () => {
    const first = renderDesign({ design, request: { seed: 42 } });
    const second = renderDesign({ design, request: { seed: 42 } });

    expect(first.svg).toBe(second.svg);
    expect(first.artifact.hash).toBe(second.artifact.hash);
    expect(first.artifact).toEqual({
      kind: "vector",
      hash: first.artifact.hash,
      width: 64,
      height: 64,
      mediaType: "image/svg+xml",
      svg: first.svg,
    });
    expect(first.svg).toContain("<circle");
    expect(first.svg).toContain('fill="#3366ff"');
  });

  it("supports svg-string and raw-svg adapters", () => {
    const stringDesign = defineDesign({
      id: "string-mark",
      title: "String Mark",
      adapter: "svg-string",
      canvas: { width: 32, height: 32 },
      args: {},
      render() {
        return '<svg width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" fill="black"/></svg>';
      },
    });

    const rawDesign = defineDesign({
      ...stringDesign,
      id: "raw-mark",
      adapter: "raw-svg",
    });

    const stringResult = renderDesign({ design: stringDesign });
    const rawResult = renderDesign({ design: rawDesign });

    expect(stringResult.artifact.hash).toBe(rawResult.artifact.hash);
    expect(stringResult.svg).toBe(rawResult.svg);
  });
});

describe("rasterizeSvg", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#ff0000" />
</svg>`;

  it("rasterizes SVG to PNG with canvas dimensions via resvg-js", () => {
    const png = rasterizeSvgToPng(svg, { renderer: "resvg-js" });

    expect(png.format).toBe("png");
    expect(png.width).toBe(100);
    expect(png.height).toBe(100);
    expect(png.renderer).toBe("resvg-js");
    expect(png.rendererVersion).toBe("resvg-js");
    expect(png.data.byteLength).toBeGreaterThan(0);
    expect(png.data[0]).toBe(0x89);
    expect(png.data[1]).toBe(0x50);
    expect(png.data[2]).toBe(0x4e);
    expect(png.data[3]).toBe(0x47);
  });

  it("reports motif-svg renderer when the native binary is available", () => {
    if (resolveMotifSvgBinary() === undefined) {
      return;
    }
    const png = rasterizeSvgToPng(svg);
    expect(png.renderer).toBe("motif-svg");
    expect(png.rendererVersion.length).toBeGreaterThan(0);
    expect(png.width).toBe(100);
    expect(png.height).toBe(100);
  });

  it("encodes PNG to WebP with matching dimensions", async () => {
    const png = rasterizeSvgToPng(svg, { renderer: "resvg-js" });
    const webp = await encodePngToWebp(png.data);

    expect(webp.format).toBe("webp");
    expect(webp.width).toBe(100);
    expect(webp.height).toBe(100);
    expect(Buffer.from(webp.data).subarray(0, 4).toString("ascii")).toBe(
      "RIFF",
    );
  });

  it("encodes PNG to JPEG and AVIF", async () => {
    const png = rasterizeSvgToPng(svg, { renderer: "resvg-js" });
    const jpeg = await encodePngToJpeg(png.data);
    const avif = await encodePngToAvif(png.data);

    expect(jpeg.format).toBe("jpeg");
    expect(jpeg.mediaType).toBe("image/jpeg");
    expect(jpeg.data[0]).toBe(0xff);
    expect(jpeg.data[1]).toBe(0xd8);
    expect(avif.format).toBe("avif");
    expect(avif.width).toBe(100);
    expect(avif.height).toBe(100);
  });
});

describe("image diff", () => {
  const red = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#ff0000"/></svg>`;
  const blue = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#0000ff"/></svg>`;

  it("reports equal bounds for same-sized SVGs", () => {
    const result = diffSvgBounds(red, blue);
    expect(result.different).toBe(false);
    expect(result.metrics.widthDelta).toBe(0);
    expect(result.metrics.heightDelta).toBe(0);
  });

  it(
    "detects pixel differences and builds a preview",
    async () => {
      const left = rasterizeSvgToPng(red, { renderer: "resvg-js" });
      const right = rasterizeSvgToPng(blue, { renderer: "resvg-js" });
      const result = await diffPngImages(left.data, right.data, "pixel");

      expect(result.different).toBe(true);
      expect(result.metrics.changedPixels).toBeGreaterThan(0);
      expect(result.metrics.maxDelta).toBeGreaterThan(0);
      expect(result.previewPng[0]).toBe(0x89);
    },
    15_000,
  );
});
