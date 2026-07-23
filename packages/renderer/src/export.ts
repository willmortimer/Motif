import type { DesignCanvas } from "@motif/core";

import { markGroup, svgDocument } from "./boards/svg-utils.ts";
import { normalizeSvg } from "./normalize.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";

export const EXPORT_RECIPES = ["mark", "app-icon"] as const;
export type ExportRecipe = (typeof EXPORT_RECIPES)[number];

export function isExportRecipe(value: string): value is ExportRecipe {
  return (EXPORT_RECIPES as readonly string[]).includes(value);
}

const APP_ICON_SIZE = 1024;
const APP_ICON_INSET = 84;
const APP_ICON_MARK_SIZE = 856;
const DEFAULT_APP_ICON_BACKGROUND = "#1a1a1a";

export interface ExportMarkOptions {
  /** Rendered design SVG. */
  svg: string;
  includePng?: boolean;
  pixelRatio?: number;
}

export interface ExportMarkResult {
  recipe: "mark";
  svg: string;
  width: number;
  height: number;
  hash: string;
  png?: {
    data: Uint8Array;
    width: number;
    height: number;
  };
}

export interface ExportAppIconOptions {
  /** Rendered design SVG. */
  svg: string;
  canvas?: DesignCanvas;
  background?: string;
  includePng?: boolean;
  pixelRatio?: number;
}

export interface ExportAppIconResult {
  recipe: "app-icon";
  svg: string;
  width: number;
  height: number;
  hash: string;
  background: string;
  png?: {
    data: Uint8Array;
    width: number;
    height: number;
  };
}

function resolveAppIconBackground(
  canvas: DesignCanvas | undefined,
  override: string | undefined,
): string {
  if (override !== undefined) {
    return override;
  }
  const background = canvas?.background;
  if (background !== undefined && background !== "transparent") {
    return background;
  }
  return DEFAULT_APP_ICON_BACKGROUND;
}

/**
 * Export the mark recipe: transparent vector output at native canvas size.
 */
export function exportMark(options: ExportMarkOptions): ExportMarkResult {
  const normalized = normalizeSvg(options.svg);
  const result: ExportMarkResult = {
    recipe: "mark",
    svg: normalized.svg,
    width: normalized.width,
    height: normalized.height,
    hash: normalized.hash,
  };

  if (options.includePng) {
    const png = rasterizeSvgToPng(normalized.svg, {
      pixelRatio: options.pixelRatio ?? 1,
    });
    result.png = {
      data: png.data,
      width: png.width,
      height: png.height,
    };
  }

  return result;
}

/**
 * Export the app-icon recipe: 1024×1024 full-bleed background with inset mark.
 * No platform mask is baked into the output.
 */
export function exportAppIcon(options: ExportAppIconOptions): ExportAppIconResult {
  const background = resolveAppIconBackground(options.canvas, options.background);
  const embedded = markGroup(options.svg, {
    x: APP_ICON_INSET,
    y: APP_ICON_INSET,
    size: APP_ICON_MARK_SIZE,
  });
  const svg = svgDocument(APP_ICON_SIZE, APP_ICON_SIZE, embedded, background);
  const normalized = normalizeSvg(svg);

  const result: ExportAppIconResult = {
    recipe: "app-icon",
    svg: normalized.svg,
    width: APP_ICON_SIZE,
    height: APP_ICON_SIZE,
    hash: normalized.hash,
    background,
  };

  if (options.includePng) {
    const png = rasterizeSvgToPng(normalized.svg, {
      pixelRatio: options.pixelRatio ?? 1,
    });
    result.png = {
      data: png.data,
      width: png.width,
      height: png.height,
    };
  }

  return result;
}
