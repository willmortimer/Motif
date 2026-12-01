import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

export type RasterFormat = "png" | "webp" | "jpeg" | "avif";

export interface RasterizeSvgOptions {
  pixelRatio?: number;
  /**
   * Load the host font database. Default false: a full scan costs seconds
   * per `Resvg` instance and makes icon receipts depend on the machine.
   * Pass true, or `fontFiles`, when the SVG actually uses text.
   */
  loadSystemFonts?: boolean;
  fontFiles?: readonly string[];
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
}

/**
 * Rasterize normalized SVG to PNG via resvg.
 */
export function rasterizeSvgToPng(
  svg: string,
  options: RasterizeSvgOptions = {},
): RasterizedImage {
  const pixelRatio = options.pixelRatio ?? 1;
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
  };
}

async function encodeWithSharp(
  pngData: Uint8Array,
  format: Exclude<RasterFormat, "png">,
): Promise<RasterizedImage> {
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

  return {
    data: new Uint8Array(buffer),
    width,
    height,
    format,
    mediaType,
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
 * Rasterize SVG directly to WebP (resvg → PNG → Sharp).
 */
export async function rasterizeSvgToWebp(
  svg: string,
  options: RasterizeSvgOptions = {},
): Promise<RasterizedImage> {
  const png = rasterizeSvgToPng(svg, options);
  return encodePngToWebp(png.data);
}
