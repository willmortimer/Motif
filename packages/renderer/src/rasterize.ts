import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Resvg } from "@resvg/resvg-js";

import { readSvgSize } from "./boards/svg-utils.ts";
import { loadSharp } from "./load-sharp.ts";
import {
  motifSvgBatch,
  motifSvgRender,
  motifSvgVersion,
  resolveMotifSvgBinary,
  type MotifSvgBatchJob,
} from "./motif-svg.ts";

export type RasterFormat = "png" | "webp" | "jpeg" | "avif";

export type RasterRenderer = "motif-svg" | "resvg-js" | "sharp";

export interface RasterizeSvgOptions {
  pixelRatio?: number;
  /**
   * Exact PNG width for native motif-svg. When both `width` and `height` are
   * set, motif-svg rasters at that pixel size (no post-resize). Otherwise size
   * comes from the SVG document times `pixelRatio`.
   */
  width?: number;
  /**
   * Exact PNG height for native motif-svg (see `width`).
   */
  height?: number;
  /**
   * Load the host font database. Default false: a full scan costs seconds
   * per `Resvg` instance and makes icon receipts depend on the machine.
   * Pass true, or `fontFiles`, when the SVG actually uses text.
   * Only applies when `renderer` is `"resvg-js"`.
   */
  loadSystemFonts?: boolean;
  fontFiles?: readonly string[];
  /**
   * SVG raster backend. Default `"motif-svg"` (native resvg). Pass
   * `"resvg-js"` to keep the Node binding for comparison / fallback opt-in.
   */
  renderer?: RasterRenderer;
}

export interface RasterizedImage {
  data: Uint8Array;
  width: number;
  height: number;
  format: RasterFormat;
  mediaType:
    | "image/png"
    | "image/webp"
    | "image/jpeg"
    | "image/avif";
  /** SVG→PNG backend that produced this image (or provenance copied by helpers). */
  renderer: RasterRenderer;
  /**
   * For motif-svg: the `resvg` field from `motif-svg version`.
   * For resvg-js: the literal `"resvg-js"`.
   */
  rendererVersion: string;
}

function resolveRasterSize(
  svg: string,
  pixelRatio: number,
): { width: number; height: number } {
  let width: number;
  let height: number;
  try {
    ({ width, height } = readSvgSize(svg));
  } catch {
    throw new Error(
      "Cannot determine SVG raster size: document needs width/height attributes or a viewBox",
    );
  }
  if (!(width > 0) || !(height > 0)) {
    throw new Error(
      "Cannot determine SVG raster size: width and height must be positive",
    );
  }
  return {
    width: Math.max(1, Math.round(width * pixelRatio)),
    height: Math.max(1, Math.round(height * pixelRatio)),
  };
}

function requireMotifSvgBinary(): void {
  if (resolveMotifSvgBinary() === undefined) {
    throw new Error(
      "motif-svg binary not found. Set MOTIF_SVG or build native/motif-svg (release or debug). Pass renderer: \"resvg-js\" to use @resvg/resvg-js instead.",
    );
  }
}

function motifSvgRendererVersionFromCache(): string {
  const version = motifSvgVersion();
  const rendererVersion = version.resvg;
  if (rendererVersion === undefined || rendererVersion.length === 0) {
    throw new Error(
      "motif-svg version did not report a resvg version after a successful render",
    );
  }
  return rendererVersion;
}

function rasterizeWithMotifSvg(
  svg: string,
  width: number,
  height: number,
): RasterizedImage {
  requireMotifSvgBinary();

  const dir = mkdtempSync(path.join(tmpdir(), "motif-raster-"));
  const svgPath = path.join(dir, "input.svg");
  const pngPath = path.join(dir, "output.png");
  try {
    writeFileSync(svgPath, svg, "utf8");
    const rendered = motifSvgRender(svgPath, width, height, pngPath);
    const data = new Uint8Array(readFileSync(pngPath));
    const rendererVersion = motifSvgRendererVersionFromCache();
    return {
      data,
      width: rendered.width,
      height: rendered.height,
      format: "png",
      mediaType: "image/png",
      renderer: "motif-svg",
      rendererVersion,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function rasterizeWithResvgJs(
  svg: string,
  options: RasterizeSvgOptions,
  pixelRatio: number,
): RasterizedImage {
  const resvg = new Resvg(svg, {
    font: {
      loadSystemFonts: options.loadSystemFonts ?? false,
      ...(options.fontFiles !== undefined && options.fontFiles.length > 0
        ? { fontFiles: [...options.fontFiles] }
        : {}),
    },
    ...(pixelRatio === 1
      ? { fitTo: { mode: "original" as const } }
      : { fitTo: { mode: "zoom" as const, value: pixelRatio } }),
  });
  const rendered = resvg.render();
  const pngData = rendered.asPng();

  return {
    data: pngData,
    width: rendered.width,
    height: rendered.height,
    format: "png",
    mediaType: "image/png",
    renderer: "resvg-js",
    rendererVersion: "resvg-js",
  };
}

/**
 * Rasterize normalized SVG to PNG.
 * Default backend is native motif-svg; pass `renderer: "resvg-js"` for the Node binding.
 * When `width` and `height` are both provided, motif-svg rasters at that exact
 * pixel size (actual-size / profile path). Otherwise size is SVG × pixelRatio.
 */
export function rasterizeSvgToPng(
  svg: string,
  options: RasterizeSvgOptions = {},
): RasterizedImage {
  const pixelRatio = options.pixelRatio ?? 1;
  const renderer = options.renderer ?? "motif-svg";

  if (renderer === "resvg-js") {
    return rasterizeWithResvgJs(svg, options, pixelRatio);
  }

  const explicitWidth = options.width;
  const explicitHeight = options.height;
  if (
    typeof explicitWidth === "number" &&
    typeof explicitHeight === "number" &&
    explicitWidth > 0 &&
    explicitHeight > 0
  ) {
    return rasterizeWithMotifSvg(
      svg,
      Math.max(1, Math.round(explicitWidth)),
      Math.max(1, Math.round(explicitHeight)),
    );
  }

  const { width, height } = resolveRasterSize(svg, pixelRatio);
  return rasterizeWithMotifSvg(svg, width, height);
}

/**
 * Rasterize many SVG strings to PNG via one `motif-svg batch` process.
 * Uses the batch stdout `resvg` field for `rendererVersion` (no extra version spawn).
 */
export function rasterizeSvgsToPng(
  items: readonly string[],
  options: RasterizeSvgOptions = {},
): RasterizedImage[] {
  const pixelRatio = options.pixelRatio ?? 1;
  const renderer = options.renderer ?? "motif-svg";

  if (renderer === "resvg-js") {
    return items.map((svg) => rasterizeWithResvgJs(svg, options, pixelRatio));
  }

  if (items.length === 0) {
    return [];
  }

  requireMotifSvgBinary();

  const dir = mkdtempSync(path.join(tmpdir(), "motif-raster-batch-"));
  try {
    const jobs: MotifSvgBatchJob[] = [];

    for (let i = 0; i < items.length; i += 1) {
      const svg = items[i]!;
      const size = resolveRasterSize(svg, pixelRatio);
      const id = String(i);
      const svgPath = path.join(dir, `${id}.svg`);
      const pngPath = path.join(dir, `${id}.png`);
      writeFileSync(svgPath, svg, "utf8");
      jobs.push({
        id,
        file: svgPath,
        width: size.width,
        height: size.height,
        output: pngPath,
      });
    }

    const jobsPath = path.join(dir, "jobs.json");
    const batch = motifSvgBatch(jobs, jobsPath);
    if (batch.resvg.length === 0) {
      throw new Error("motif-svg batch did not report a resvg version");
    }
    if (batch.count !== items.length || batch.items.length !== items.length) {
      throw new Error(
        `motif-svg batch count mismatch: expected ${String(items.length)}, got ${String(batch.count)}`,
      );
    }

    const byId = new Map(batch.items.map((item) => [item.id, item]));
    const results: RasterizedImage[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const id = String(i);
      const item = byId.get(id);
      if (item === undefined) {
        throw new Error(`motif-svg batch missing result for id ${id}`);
      }
      const data = new Uint8Array(readFileSync(item.output));
      results.push({
        data,
        width: item.width,
        height: item.height,
        format: "png",
        mediaType: "image/png",
        renderer: "motif-svg",
        rendererVersion: batch.resvg,
      });
    }
    return results;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function encodeWithSharp(
  pngData: Uint8Array,
  format: Exclude<RasterFormat, "png">,
): Promise<RasterizedImage> {
  const sharp = await loadSharp();
  let pipeline = sharp(pngData);
  switch (format) {
    case "webp":
      pipeline = pipeline.webp();
      break;
    case "jpeg":
      pipeline = pipeline.flatten({ background: "#ffffff" }).jpeg({ quality: 90 });
      break;
    case "avif":
      pipeline = pipeline.avif({ quality: 45 });
      break;
    default: {
      const _exhaustive: never = format;
      throw new Error(`Unsupported raster format: ${_exhaustive}`);
    }
  }

  const buffer = await pipeline.toBuffer();
  const metadata = await sharp(buffer).metadata();
  const width = metadata.width;
  const height = metadata.height;
  if (width === undefined || height === undefined) {
    throw new Error(`${format} encoder did not return image dimensions`);
  }

  const mediaType =
    format === "webp"
      ? "image/webp"
      : format === "jpeg"
        ? "image/jpeg"
        : "image/avif";

  // Sharp only re-encodes PNG bytes. It is not the SVG renderer.
  return {
    data: new Uint8Array(buffer),
    width,
    height,
    format,
    mediaType,
    renderer: "sharp",
    rendererVersion: "sharp",
  };
}

/**
 * Encode PNG bytes to WebP via Sharp.
 */
export async function encodePngToWebp(
  pngData: Uint8Array,
): Promise<RasterizedImage> {
  return encodeWithSharp(pngData, "webp");
}

/**
 * Encode PNG bytes to JPEG via Sharp (opaque white matte).
 */
export async function encodePngToJpeg(
  pngData: Uint8Array,
): Promise<RasterizedImage> {
  return encodeWithSharp(pngData, "jpeg");
}

/**
 * Encode PNG bytes to AVIF via Sharp.
 */
export async function encodePngToAvif(
  pngData: Uint8Array,
): Promise<RasterizedImage> {
  return encodeWithSharp(pngData, "avif");
}

/**
 * Encode PNG to a non-PNG raster format.
 */
export async function encodePngToFormat(
  pngData: Uint8Array,
  format: Exclude<RasterFormat, "png">,
): Promise<RasterizedImage> {
  return encodeWithSharp(pngData, format);
}

/**
 * Rasterize SVG directly to WebP (motif-svg/resvg-js → PNG → Sharp).
 */
export async function rasterizeSvgToWebp(
  svg: string,
  options: RasterizeSvgOptions = {},
): Promise<RasterizedImage> {
  const png = rasterizeSvgToPng(svg, options);
  const webp = await encodePngToWebp(png.data);
  return {
    ...webp,
    renderer: png.renderer,
    rendererVersion: png.rendererVersion,
  };
}
