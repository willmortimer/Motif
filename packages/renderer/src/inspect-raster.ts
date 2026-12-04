import { loadSharp } from "./load-sharp.ts";

export interface RasterInspection {
  width: number;
  height: number;
  channels: number;
  hasAlpha: boolean;
  format?: string;
  bytes: number;
  /** Mean luminance 0–1 across RGB (ignores alpha). */
  meanLuminance: number;
  isEmpty: boolean;
}

/**
 * Inspect a raster buffer (typically PNG) for dimensions and content signals.
 */
export async function inspectRaster(
  data: Uint8Array,
): Promise<RasterInspection> {
  const sharp = await loadSharp();
  const image = sharp(data);
  const metadata = await image.metadata();
  const width = metadata.width;
  const height = metadata.height;
  if (width === undefined || height === undefined) {
    throw new Error("Raster inspector could not read image dimensions");
  }

  const channels = metadata.channels ?? 3;
  const hasAlpha = metadata.hasAlpha === true;
  const stats = await image.stats();
  const rgb = stats.channels.slice(0, Math.min(3, stats.channels.length));
  const mean =
    rgb.length === 0
      ? 0
      : rgb.reduce((sum, channel) => sum + channel.mean, 0) / rgb.length / 255;

  const alphaChannel = hasAlpha ? stats.channels[channels - 1] : undefined;
  const isEmpty =
    (alphaChannel !== undefined && alphaChannel.mean < 1) ||
    (rgb.length > 0 &&
      rgb.every((channel) => channel.min === channel.max) &&
      mean < 0.01);

  return {
    width,
    height,
    channels,
    hasAlpha,
    ...(metadata.format !== undefined ? { format: metadata.format } : {}),
    bytes: data.byteLength,
    meanLuminance: Number(mean.toFixed(4)),
    isEmpty,
  };
}
