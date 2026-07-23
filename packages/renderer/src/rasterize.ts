import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

export type RasterFormat = "png" | "webp";

export interface RasterizeSvgOptions {
  pixelRatio?: number;
}

export interface RasterizedImage {
  data: Uint8Array;
  width: number;
  height: number;
  format: RasterFormat;
  mediaType: "image/png" | "image/webp";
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

/**
 * Encode PNG bytes to WebP via Sharp.
 */
export async function encodePngToWebp(
  pngData: Uint8Array,
): Promise<RasterizedImage> {
  const webpBuffer = await sharp(pngData).webp().toBuffer();
  const metadata = await sharp(webpBuffer).metadata();
  const width = metadata.width;
  const height = metadata.height;

  if (width === undefined || height === undefined) {
    throw new Error("WebP encoder did not return image dimensions");
  }

  return {
    data: new Uint8Array(webpBuffer),
    width,
    height,
    format: "webp",
    mediaType: "image/webp",
  };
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
