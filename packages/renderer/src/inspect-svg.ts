import { normalizeSvg } from "./normalize.ts";

export interface SvgElementCounts {
  path: number;
  rect: number;
  circle: number;
  ellipse: number;
  line: number;
  polyline: number;
  polygon: number;
  text: number;
  tspan: number;
  use: number;
  image: number;
  g: number;
  gradient: number;
  mask: number;
  clipPath: number;
  filter: number;
}

export interface SvgInspection {
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  hash: string;
  colors: string[];
  fonts: string[];
  hasText: boolean;
  hasEmbeddedRaster: boolean;
  hasExternalReferences: boolean;
  hasGradients: boolean;
  hasMasks: boolean;
  hasFilters: boolean;
  hasScripts: boolean;
  elementCounts: SvgElementCounts;
  /** Approximate ink bbox from geometry attributes when parseable. */
  visualBounds?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

const COLOR_ATTR_RE =
  /(?:fill|stroke|stop-color|flood-color|lighting-color)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
const STYLE_COLOR_RE =
  /(?:fill|stroke|stop-color)\s*:\s*([^;"']+)/gi;
const FONT_FAMILY_RE =
  /font-family\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|([^;"'\s>]+))/gi;
const EXTERNAL_URL_RE =
  /(?:href|xlink:href)\s*=\s*(?:"|')https?:\/\/[^"']+(?:"|')/i;
const DATA_IMAGE_RE = /data:image\/[^"'\s>]+/i;
const IMAGE_TAG_RE = /<image\b/i;
const SCRIPT_RE = /<script\b|on[a-z]+\s*=/i;

function countTag(svg: string, tag: string): number {
  const re = new RegExp(`<${tag}\\b`, "gi");
  return (svg.match(re) ?? []).length;
}

function pushUnique(list: string[], value: string): void {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed === "none" ||
    trimmed === "transparent" ||
    trimmed.startsWith("url(")
  ) {
    return;
  }
  if (!list.includes(trimmed)) {
    list.push(trimmed);
  }
}

function collectColors(svg: string): string[] {
  const colors: string[] = [];
  for (const match of svg.matchAll(COLOR_ATTR_RE)) {
    pushUnique(colors, match[1] ?? match[2] ?? "");
  }
  for (const match of svg.matchAll(STYLE_COLOR_RE)) {
    pushUnique(colors, match[1] ?? "");
  }
  return colors.sort((a, b) => a.localeCompare(b));
}

function collectFonts(svg: string): string[] {
  const fonts: string[] = [];
  for (const match of svg.matchAll(FONT_FAMILY_RE)) {
    const value = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (value.length > 0 && !fonts.includes(value)) {
      fonts.push(value);
    }
  }
  return fonts.sort((a, b) => a.localeCompare(b));
}

function estimateVisualBounds(
  svg: string,
): { x: number; y: number; width: number; height: number } | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const expand = (x: number, y: number, w = 0, h = 0) => {
    if (![x, y, w, h].every(Number.isFinite)) {
      return;
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  };

  for (const match of svg.matchAll(
    /<rect\b[^>]*\bx\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\by\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\bheight\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  )) {
    expand(
      Number(match[1] ?? match[2] ?? match[3]),
      Number(match[4] ?? match[5] ?? match[6]),
      Number(match[7] ?? match[8] ?? match[9]),
      Number(match[10] ?? match[11] ?? match[12]),
    );
  }

  for (const match of svg.matchAll(
    /<circle\b[^>]*\bcx\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\bcy\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\br\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  )) {
    const cx = Number(match[1] ?? match[2] ?? match[3]);
    const cy = Number(match[4] ?? match[5] ?? match[6]);
    const r = Number(match[7] ?? match[8] ?? match[9]);
    expand(cx - r, cy - r, r * 2, r * 2);
  }

  if (
    !Number.isFinite(minX) ||
    !Number.isFinite(minY) ||
    !Number.isFinite(maxX) ||
    !Number.isFinite(maxY)
  ) {
    return undefined;
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Inspect a normalized SVG for geometry, color, and production-safety signals.
 */
export function inspectSvg(svg: string): SvgInspection {
  const normalized = normalizeSvg(svg);
  const source = normalized.svg;
  const elementCounts: SvgElementCounts = {
    path: countTag(source, "path"),
    rect: countTag(source, "rect"),
    circle: countTag(source, "circle"),
    ellipse: countTag(source, "ellipse"),
    line: countTag(source, "line"),
    polyline: countTag(source, "polyline"),
    polygon: countTag(source, "polygon"),
    text: countTag(source, "text"),
    tspan: countTag(source, "tspan"),
    use: countTag(source, "use"),
    image: countTag(source, "image"),
    g: countTag(source, "g"),
    gradient: countTag(source, "linearGradient") + countTag(source, "radialGradient"),
    mask: countTag(source, "mask"),
    clipPath: countTag(source, "clipPath"),
    filter: countTag(source, "filter"),
  };

  const visualBounds = estimateVisualBounds(source);
  const fonts = collectFonts(source);

  return {
    width: normalized.width,
    height: normalized.height,
    ...(normalized.viewBox !== undefined ? { viewBox: normalized.viewBox } : {}),
    hash: normalized.hash,
    colors: collectColors(source),
    fonts,
    hasText: elementCounts.text > 0 || elementCounts.tspan > 0,
    hasEmbeddedRaster: DATA_IMAGE_RE.test(source) || IMAGE_TAG_RE.test(source),
    hasExternalReferences: EXTERNAL_URL_RE.test(source),
    hasGradients: elementCounts.gradient > 0,
    hasMasks: elementCounts.mask > 0 || elementCounts.clipPath > 0,
    hasFilters: elementCounts.filter > 0,
    hasScripts: SCRIPT_RE.test(source),
    elementCounts,
    ...(visualBounds !== undefined ? { visualBounds } : {}),
  };
}
