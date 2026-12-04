import { loadSharp } from "./load-sharp.ts";
import { normalizeSvg, type NormalizeSvgResult } from "./normalize.ts";

export type ImageDiffMode = "pixel" | "alpha";

export interface BoundsSnapshot {
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
}

export interface BoundsDiffMetrics {
  left: BoundsSnapshot;
  right: BoundsSnapshot;
  widthDelta: number;
  heightDelta: number;
  viewBoxEqual: boolean;
}

export interface BoundsDiffResult {
  different: boolean;
  metrics: BoundsDiffMetrics;
}

export interface RasterDiffMetrics {
  width: number;
  height: number;
  totalPixels: number;
  changedPixels: number;
  changedPercent: number;
  maxDelta: number;
}

export interface RasterDiffResult {
  different: boolean;
  metrics: RasterDiffMetrics;
  previewPng: Uint8Array;
}

function viewBoxEqual(
  left: [number, number, number, number] | undefined,
  right: [number, number, number, number] | undefined,
): boolean {
  if (left === undefined && right === undefined) {
    return true;
  }
  if (left === undefined || right === undefined) {
    return false;
  }
  return (
    left[0] === right[0] &&
    left[1] === right[1] &&
    left[2] === right[2] &&
    left[3] === right[3]
  );
}

/**
 * Compare SVG dimensions / viewBox from normalizeSvg.
 */
export function diffSvgBounds(leftSvg: string, rightSvg: string): BoundsDiffResult {
  const left = normalizeSvg(leftSvg);
  const right = normalizeSvg(rightSvg);
  return diffNormalizedBounds(left, right);
}

export function diffNormalizedBounds(
  left: Pick<NormalizeSvgResult, "width" | "height" | "viewBox">,
  right: Pick<NormalizeSvgResult, "width" | "height" | "viewBox">,
): BoundsDiffResult {
  const viewBoxesMatch = viewBoxEqual(left.viewBox, right.viewBox);
  const different =
    left.width !== right.width ||
    left.height !== right.height ||
    !viewBoxesMatch;

  return {
    different,
    metrics: {
      left: {
        width: left.width,
        height: left.height,
        ...(left.viewBox !== undefined ? { viewBox: left.viewBox } : {}),
      },
      right: {
        width: right.width,
        height: right.height,
        ...(right.viewBox !== undefined ? { viewBox: right.viewBox } : {}),
      },
      widthDelta: right.width - left.width,
      heightDelta: right.height - left.height,
      viewBoxEqual: viewBoxesMatch,
    },
  };
}

/**
 * Pixel or alpha-channel diff of two PNG buffers via Sharp raw RGBA.
 * Writes a red/transparent preview highlighting changed pixels.
 */
export async function diffPngImages(
  leftPng: Uint8Array,
  rightPng: Uint8Array,
  mode: ImageDiffMode = "pixel",
): Promise<RasterDiffResult> {
  const sharp = await loadSharp();
  const leftImage = sharp(leftPng).ensureAlpha();
  const rightImage = sharp(rightPng).ensureAlpha();
  const leftMeta = await leftImage.metadata();
  const rightMeta = await rightImage.metadata();

  const leftWidth = leftMeta.width;
  const leftHeight = leftMeta.height;
  const rightWidth = rightMeta.width;
  const rightHeight = rightMeta.height;

  if (
    leftWidth === undefined ||
    leftHeight === undefined ||
    rightWidth === undefined ||
    rightHeight === undefined
  ) {
    throw new Error("PNG metadata missing width/height");
  }

  if (leftWidth !== rightWidth || leftHeight !== rightHeight) {
    const width = Math.max(leftWidth, rightWidth);
    const height = Math.max(leftHeight, rightHeight);
    const totalPixels = width * height;
    const preview = await sharp({
      create: {
        width,
        height,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    return {
      different: true,
      metrics: {
        width,
        height,
        totalPixels,
        changedPixels: totalPixels,
        changedPercent: 100,
        maxDelta: 255,
      },
      previewPng: new Uint8Array(preview),
    };
  }

  const width = leftWidth;
  const height = leftHeight;
  const totalPixels = width * height;

  const [leftRaw, rightRaw] = await Promise.all([
    leftImage.raw().toBuffer(),
    rightImage.raw().toBuffer(),
  ]);

  const preview = Buffer.alloc(totalPixels * 4, 0);
  let changedPixels = 0;
  let maxDelta = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const offset = i * 4;
    let delta = 0;
    let changed = false;

    switch (mode) {
      case "alpha": {
        delta = Math.abs(leftRaw[offset + 3]! - rightRaw[offset + 3]!);
        changed = delta > 0;
        break;
      }
      case "pixel": {
        const dr = Math.abs(leftRaw[offset]! - rightRaw[offset]!);
        const dg = Math.abs(leftRaw[offset + 1]! - rightRaw[offset + 1]!);
        const db = Math.abs(leftRaw[offset + 2]! - rightRaw[offset + 2]!);
        const da = Math.abs(leftRaw[offset + 3]! - rightRaw[offset + 3]!);
        delta = Math.max(dr, dg, db, da);
        changed = delta > 0;
        break;
      }
      default: {
        const exhaustive: never = mode;
        throw new Error(`Unsupported image diff mode: ${String(exhaustive)}`);
      }
    }

    if (changed) {
      changedPixels += 1;
      if (delta > maxDelta) {
        maxDelta = delta;
      }
      preview[offset] = 255;
      preview[offset + 1] = 0;
      preview[offset + 2] = 0;
      preview[offset + 3] = 255;
    }
  }

  const previewPng = await sharp(preview, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer();

  const changedPercent =
    totalPixels === 0 ? 0 : (changedPixels / totalPixels) * 100;

  return {
    different: changedPixels > 0,
    metrics: {
      width,
      height,
      totalPixels,
      changedPixels,
      changedPercent,
      maxDelta,
    },
    previewPng: new Uint8Array(previewPng),
  };
}
