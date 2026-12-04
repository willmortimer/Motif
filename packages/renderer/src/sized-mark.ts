import { markGroup, svgDocument } from "./boards/svg-utils.ts";
import { loadSharp } from "./load-sharp.ts";
import { normalizeSvg } from "./normalize.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";

/**
 * Produce a square SVG with the mark scaled to fill `size`, optional background.
 */
export function sizedMarkSvg(
  svg: string,
  size: number,
  background: string | "transparent" = "transparent",
): string {
  const inset = Math.round(size * 0.08);
  const markSize = size - inset * 2;
  const embedded = markGroup(svg, { x: inset, y: inset, size: markSize });
  return normalizeSvg(svgDocument(size, size, embedded, background)).svg;
}

/**
 * Rasterize the mark into a square PNG at `size`.
 */
export function rasterizeMarkPng(
  svg: string,
  size: number,
  background: string | "transparent" = "transparent",
): { data: Uint8Array; width: number; height: number } {
  const doc = sizedMarkSvg(svg, size, background);
  const png = rasterizeSvgToPng(doc);
  return { data: png.data, width: png.width, height: png.height };
}

/**
 * Resize an existing PNG to an exact square (or WxH) via Sharp.
 */
export async function resizePng(
  png: Uint8Array,
  width: number,
  height: number = width,
): Promise<Uint8Array> {
  const sharp = await loadSharp();
  const buffer = await sharp(png)
    .resize(width, height, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  return new Uint8Array(buffer);
}
