import type { DesignCanvas } from "@motif/core";

import { markGroup, svgDocument, escapeXml } from "./boards/svg-utils.ts";
import { encodeIcns, icnsTypeForSize } from "./icns.ts";
import { encodeIco } from "./ico.ts";
import { normalizeSvg } from "./normalize.ts";
import { optimizeSvg } from "./optimize-svg.ts";
import {
  buildProvenance,
  provenanceFile,
  type ExportFile,
  type RecipeBundle,
} from "./provenance.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";
import { rasterizeMarkPng, sizedMarkSvg } from "./sized-mark.ts";

export const EXPORT_RECIPES = [
  "mark",
  "app-icon",
  "favicon",
  "ios-app-icon",
  "android-icon",
  "macos-icon",
  "social-card",
] as const;

export type ExportRecipe = (typeof EXPORT_RECIPES)[number];

export function isExportRecipe(value: string): value is ExportRecipe {
  return (EXPORT_RECIPES as readonly string[]).includes(value);
}

const APP_ICON_SIZE = 1024;
const APP_ICON_INSET = 84;
const APP_ICON_MARK_SIZE = 856;
const DEFAULT_APP_ICON_BACKGROUND = "#1a1a1a";

export interface ExportMarkOptions {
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

export interface RecipeExportOptions {
  svg: string;
  designId: string;
  variantId: string;
  canvas?: DesignCanvas;
  background?: string;
  name?: string;
  motifVersion?: string;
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

function pushPng(
  files: ExportFile[],
  relativePath: string,
  png: { data: Uint8Array; width: number; height: number },
): void {
  files.push({
    relativePath,
    data: png.data,
    format: "png",
    mediaType: "image/png",
    width: png.width,
    height: png.height,
  });
}

function finalizeBundle(
  recipe: ExportRecipe,
  options: RecipeExportOptions,
  files: ExportFile[],
): RecipeBundle {
  const manifest = buildProvenance({
    recipe,
    designId: options.designId,
    variantId: options.variantId,
    sourceSvg: options.svg,
    files,
    ...(options.motifVersion !== undefined
      ? { motifVersion: options.motifVersion }
      : {}),
  });
  return {
    recipe,
    files: [...files, provenanceFile(manifest)],
  };
}

/**
 * Export the mark recipe: transparent vector output at native canvas size.
 * SVG is optimized with the `production-logo` SVGO profile.
 */
export function exportMark(options: ExportMarkOptions): ExportMarkResult {
  const normalized = normalizeSvg(options.svg);
  const optimized = optimizeSvg(normalized.svg, { profile: "production-logo" });
  const finalSvg = normalizeSvg(optimized);
  const result: ExportMarkResult = {
    recipe: "mark",
    svg: finalSvg.svg,
    width: finalSvg.width,
    height: finalSvg.height,
    hash: finalSvg.hash,
  };

  if (options.includePng) {
    const png = rasterizeSvgToPng(finalSvg.svg, {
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
 * SVG is optimized with the `production-logo` SVGO profile.
 */
export function exportAppIcon(options: ExportAppIconOptions): ExportAppIconResult {
  const background = resolveAppIconBackground(options.canvas, options.background);
  const embedded = markGroup(options.svg, {
    x: APP_ICON_INSET,
    y: APP_ICON_INSET,
    size: APP_ICON_MARK_SIZE,
  });
  const composed = svgDocument(APP_ICON_SIZE, APP_ICON_SIZE, embedded, background);
  const normalized = normalizeSvg(composed);
  const optimized = optimizeSvg(normalized.svg, { profile: "production-logo" });
  const finalSvg = normalizeSvg(optimized);

  const result: ExportAppIconResult = {
    recipe: "app-icon",
    svg: finalSvg.svg,
    width: APP_ICON_SIZE,
    height: APP_ICON_SIZE,
    hash: finalSvg.hash,
    background,
  };

  if (options.includePng) {
    const png = rasterizeSvgToPng(finalSvg.svg, {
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

export function exportMarkBundle(options: RecipeExportOptions): RecipeBundle {
  const exported = exportMark({
    svg: options.svg,
    includePng: true,
  });
  const files: ExportFile[] = [
    {
      relativePath: "mark.svg",
      data: exported.svg,
      format: "svg",
      mediaType: "image/svg+xml",
      width: exported.width,
      height: exported.height,
    },
  ];
  if (exported.png) {
    pushPng(files, "mark.png", exported.png);
  }
  return finalizeBundle("mark", options, files);
}

export function exportAppIconBundle(options: RecipeExportOptions): RecipeBundle {
  const exported = exportAppIcon({
    svg: options.svg,
    ...(options.canvas !== undefined ? { canvas: options.canvas } : {}),
    ...(options.background !== undefined
      ? { background: options.background }
      : {}),
    includePng: true,
  });
  const files: ExportFile[] = [
    {
      relativePath: "app-icon.svg",
      data: exported.svg,
      format: "svg",
      mediaType: "image/svg+xml",
      width: exported.width,
      height: exported.height,
    },
  ];
  if (exported.png) {
    pushPng(files, "app-icon.png", exported.png);
  }
  return finalizeBundle("app-icon", options, files);
}

/**
 * Web favicon package: SVG, ICO, PNGs, apple-touch, android chrome, webmanifest.
 */
export function exportFaviconBundle(options: RecipeExportOptions): RecipeBundle {
  const background = resolveAppIconBackground(
    options.canvas,
    options.background,
  );
  const faviconSvg = optimizeSvg(sizedMarkSvg(options.svg, 32, "transparent"), {
    profile: "favicon",
  });
  const files: ExportFile[] = [
    {
      relativePath: "favicon.svg",
      data: faviconSvg,
      format: "svg",
      mediaType: "image/svg+xml",
      width: 32,
      height: 32,
    },
  ];

  const sizes = [16, 32, 48, 180, 192, 512] as const;
  const pngBySize = new Map<
    number,
    { data: Uint8Array; width: number; height: number }
  >();
  for (const size of sizes) {
    const bg = size >= 180 ? background : "transparent";
    pngBySize.set(size, rasterizeMarkPng(options.svg, size, bg));
  }

  pushPng(files, "favicon-16x16.png", pngBySize.get(16)!);
  pushPng(files, "favicon-32x32.png", pngBySize.get(32)!);
  pushPng(files, "apple-touch-icon.png", pngBySize.get(180)!);
  pushPng(files, "android-chrome-192x192.png", pngBySize.get(192)!);
  pushPng(files, "android-chrome-512x512.png", pngBySize.get(512)!);

  files.push({
    relativePath: "favicon.ico",
    data: encodeIco([
      { width: 16, height: 16, png: pngBySize.get(16)!.data },
      { width: 32, height: 32, png: pngBySize.get(32)!.data },
      { width: 48, height: 48, png: pngBySize.get(48)!.data },
    ]),
    format: "ico",
    mediaType: "image/x-icon",
  });

  const name = options.name ?? options.designId;
  files.push({
    relativePath: "site.webmanifest",
    data: `${JSON.stringify(
      {
        name,
        short_name: name,
        icons: [
          {
            src: "android-chrome-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "android-chrome-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
        theme_color: background,
        background_color: background,
        display: "standalone",
      },
      null,
      2,
    )}\n`,
    format: "webmanifest",
    mediaType: "application/manifest+json",
  });

  return finalizeBundle("favicon", options, files);
}

const IOS_ICON_SIZES = [
  { idiom: "iphone", size: "20x20", scale: "2x", pixels: 40 },
  { idiom: "iphone", size: "20x20", scale: "3x", pixels: 60 },
  { idiom: "iphone", size: "29x29", scale: "2x", pixels: 58 },
  { idiom: "iphone", size: "29x29", scale: "3x", pixels: 87 },
  { idiom: "iphone", size: "40x40", scale: "2x", pixels: 80 },
  { idiom: "iphone", size: "40x40", scale: "3x", pixels: 120 },
  { idiom: "iphone", size: "60x60", scale: "2x", pixels: 120 },
  { idiom: "iphone", size: "60x60", scale: "3x", pixels: 180 },
  { idiom: "ipad", size: "20x20", scale: "1x", pixels: 20 },
  { idiom: "ipad", size: "20x20", scale: "2x", pixels: 40 },
  { idiom: "ipad", size: "29x29", scale: "1x", pixels: 29 },
  { idiom: "ipad", size: "29x29", scale: "2x", pixels: 58 },
  { idiom: "ipad", size: "40x40", scale: "1x", pixels: 40 },
  { idiom: "ipad", size: "40x40", scale: "2x", pixels: 80 },
  { idiom: "ipad", size: "76x76", scale: "1x", pixels: 76 },
  { idiom: "ipad", size: "76x76", scale: "2x", pixels: 152 },
  { idiom: "ipad", size: "83.5x83.5", scale: "2x", pixels: 167 },
  { idiom: "ios-marketing", size: "1024x1024", scale: "1x", pixels: 1024 },
] as const;

export function exportIosAppIconBundle(
  options: RecipeExportOptions,
): RecipeBundle {
  const background = resolveAppIconBackground(
    options.canvas,
    options.background,
  );
  const files: ExportFile[] = [];
  const images: Array<Record<string, string>> = [];

  for (const entry of IOS_ICON_SIZES) {
    const filename = `AppIcon-${entry.pixels}.png`;
    const png = rasterizeMarkPng(options.svg, entry.pixels, background);
    pushPng(files, `AppIcon.appiconset/${filename}`, png);
    images.push({
      idiom: entry.idiom,
      size: entry.size,
      scale: entry.scale,
      filename,
    });
  }

  files.push({
    relativePath: "AppIcon.appiconset/Contents.json",
    data: `${JSON.stringify({ images, info: { version: 1, author: "motif" } }, null, 2)}\n`,
    format: "json",
    mediaType: "application/json",
  });

  return finalizeBundle("ios-app-icon", options, files);
}

const ANDROID_DENSITIES = [
  { folder: "mipmap-mdpi", size: 48 },
  { folder: "mipmap-hdpi", size: 72 },
  { folder: "mipmap-xhdpi", size: 96 },
  { folder: "mipmap-xxhdpi", size: 144 },
  { folder: "mipmap-xxxhdpi", size: 192 },
] as const;

export function exportAndroidIconBundle(
  options: RecipeExportOptions,
): RecipeBundle {
  const background = resolveAppIconBackground(
    options.canvas,
    options.background,
  );
  const files: ExportFile[] = [];

  for (const entry of ANDROID_DENSITIES) {
    pushPng(
      files,
      `${entry.folder}/ic_launcher.png`,
      rasterizeMarkPng(options.svg, entry.size, background),
    );
  }

  pushPng(
    files,
    "playstore-icon.png",
    rasterizeMarkPng(options.svg, 512, background),
  );

  files.push({
    relativePath: "README.md",
    data: `# Android icon export

Copy each \`mipmap-*\` PNG into the matching Android resource folder as \`ic_launcher.png\`.
Use Motif \`safe-area\` boards to review adaptive-icon padding before shipping.
`,
    format: "md",
    mediaType: "text/markdown",
  });

  return finalizeBundle("android-icon", options, files);
}

const MACOS_ICNS_SIZES = [16, 32, 64, 128, 256, 512, 1024] as const;

export function exportMacosIconBundle(
  options: RecipeExportOptions,
): RecipeBundle {
  const background = resolveAppIconBackground(
    options.canvas,
    options.background,
  );
  const files: ExportFile[] = [];
  const icnsEntries: Array<{
    type: NonNullable<ReturnType<typeof icnsTypeForSize>>;
    png: Uint8Array;
  }> = [];

  for (const size of MACOS_ICNS_SIZES) {
    const png = rasterizeMarkPng(options.svg, size, background);
    pushPng(files, `AppIcon.iconset/icon_${size}x${size}.png`, png);
    const type = icnsTypeForSize(size);
    if (type) {
      icnsEntries.push({ type, png: png.data });
    }
  }

  files.push({
    relativePath: "AppIcon.icns",
    data: encodeIcns(icnsEntries),
    format: "icns",
    mediaType: "image/icns",
  });

  return finalizeBundle("macos-icon", options, files);
}

const SOCIAL_SIZES = [
  { name: "og-1200x630", width: 1200, height: 630 },
  { name: "square-1080x1080", width: 1080, height: 1080 },
  { name: "portrait-1080x1350", width: 1080, height: 1350 },
  { name: "wide-1600x900", width: 1600, height: 900 },
] as const;

export function exportSocialCardBundle(
  options: RecipeExportOptions,
): RecipeBundle {
  const background = resolveAppIconBackground(
    options.canvas,
    options.background,
  );
  const files: ExportFile[] = [];
  const label = options.name ?? options.designId;

  for (const size of SOCIAL_SIZES) {
    const markSize = Math.round(Math.min(size.width, size.height) * 0.42);
    const x = Math.round((size.width - markSize) / 2);
    const y = Math.round((size.height - markSize) / 2);
    const embedded = markGroup(options.svg, { x, y, size: markSize });
    const title = `<text x="${size.width / 2}" y="${y + markSize + 48}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="28" fill="#ffffff">${escapeXml(label)}</text>`;
    const normalized = normalizeSvg(
      svgDocument(size.width, size.height, `${embedded}\n${title}`, background),
    );
    const svg = optimizeSvg(normalized.svg, { profile: "production-logo" });
    const png = rasterizeSvgToPng(svg);
    pushPng(files, `${size.name}.png`, {
      data: png.data,
      width: png.width,
      height: png.height,
    });
    files.push({
      relativePath: `${size.name}.svg`,
      data: svg,
      format: "svg",
      mediaType: "image/svg+xml",
      width: size.width,
      height: size.height,
    });
  }

  return finalizeBundle("social-card", options, files);
}

/**
 * Dispatch a production recipe to an in-memory file bundle (includes provenance).
 */
export function buildRecipeBundle(
  recipe: ExportRecipe,
  options: RecipeExportOptions,
): RecipeBundle {
  switch (recipe) {
    case "mark":
      return exportMarkBundle(options);
    case "app-icon":
      return exportAppIconBundle(options);
    case "favicon":
      return exportFaviconBundle(options);
    case "ios-app-icon":
      return exportIosAppIconBundle(options);
    case "android-icon":
      return exportAndroidIconBundle(options);
    case "macos-icon":
      return exportMacosIconBundle(options);
    case "social-card":
      return exportSocialCardBundle(options);
    default: {
      const _exhaustive: never = recipe;
      throw new Error(`Unknown recipe: ${_exhaustive}`);
    }
  }
}
