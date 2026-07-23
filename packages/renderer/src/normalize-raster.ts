import { hashContent } from "@motif/core";

export interface NormalizeRasterResult {
  data: Uint8Array;
  width: number;
  height: number;
  hash: string;
  mediaType: "image/png";
}

/**
 * Attach stable identity metadata to a PNG buffer.
 */
export function normalizePng(
  data: Uint8Array,
  width: number,
  height: number,
): NormalizeRasterResult {
  if (data.byteLength < 8) {
    throw new Error("PNG buffer is too small");
  }
  if (data[0] !== 0x89 || data[1] !== 0x50 || data[2] !== 0x4e || data[3] !== 0x47) {
    throw new Error("Raster output must be a PNG buffer");
  }

  return {
    data,
    width,
    height,
    hash: hashContent(data),
    mediaType: "image/png",
  };
}
