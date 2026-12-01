import type { Element } from "@xmldom/xmldom";

import {
  bounds,
  measurePath,
  parseSvgPath,
  type GeometryPath,
} from "@motif/geometry";
import {
  inspectDocument,
  parseSvg,
  parseSvgLength,
  type SvgDocument,
} from "@motif/svg-document";

import { motifSvgResolved, resolveMotifSvgBinary } from "./motif-svg.ts";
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

export interface SvgInspectionBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SvgInspectionNode {
  id: string | null;
  tag: string;
  anchors: Array<[number, number]>;
  extrema: Array<[number, number]>;
  bounds: SvgInspectionBounds;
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
  /**
   * Preferred ink bbox for overlays / fit-ink.
   * When motif-svg is available this is the resolved usvg ink bounds; otherwise
   * the source-document parser estimate.
   */
  visualBounds?: SvgInspectionBounds;
  /** Source-document parser bounds (what the author wrote), when computable. */
  sourceVisualBounds?: SvgInspectionBounds;
  /** Resolved painted tight bounds from motif-svg, when the binary is available. */
  inkBounds?: SvgInspectionBounds | null;
  /** Flattened resolved path endpoints / shape corners in root user space. */
  anchors?: Array<[number, number]>;
  /** Flattened resolved curve extrema in root user space. */
  extrema?: Array<[number, number]>;
  /** Per-node resolved geometry from motif-svg, when available. */
  nodes?: SvgInspectionNode[];
}

const COLOR_ATTRS = new Set([
  "fill",
  "stroke",
  "stop-color",
  "flood-color",
  "lighting-color",
]);

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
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

function readStyleMap(style: string | null): Map<string, string> {
  const map = new Map<string, string>();
  if (!style) return map;
  for (const part of style.split(";")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim().toLowerCase();
    const value = part.slice(idx + 1).trim();
    if (key.length > 0 && value.length > 0) {
      map.set(key, value);
    }
  }
  return map;
}

function attrNumber(el: Element, name: string, fallback = 0): number {
  const raw = el.getAttribute(name);
  const parsed = parseSvgLength(raw, name);
  if (parsed !== undefined) return parsed;
  if (raw === null || raw.trim() === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function parsePoints(raw: string | null): Array<[number, number]> {
  if (!raw) return [];
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push([nums[i]!, nums[i + 1]!]);
  }
  return pts;
}

function emptyCounts(): SvgElementCounts {
  return {
    path: 0,
    rect: 0,
    circle: 0,
    ellipse: 0,
    line: 0,
    polyline: 0,
    polygon: 0,
    text: 0,
    tspan: 0,
    use: 0,
    image: 0,
    g: 0,
    gradient: 0,
    mask: 0,
    clipPath: 0,
    filter: 0,
  };
}

function countsFromCensus(
  elementCounts: Record<string, number>,
): SvgElementCounts {
  const counts = emptyCounts();
  counts.path = elementCounts.path ?? 0;
  counts.rect = elementCounts.rect ?? 0;
  counts.circle = elementCounts.circle ?? 0;
  counts.ellipse = elementCounts.ellipse ?? 0;
  counts.line = elementCounts.line ?? 0;
  counts.polyline = elementCounts.polyline ?? 0;
  counts.polygon = elementCounts.polygon ?? 0;
  counts.text = elementCounts.text ?? 0;
  counts.tspan = elementCounts.tspan ?? 0;
  counts.use = elementCounts.use ?? 0;
  counts.image = elementCounts.image ?? 0;
  counts.g = elementCounts.g ?? 0;
  counts.gradient =
    (elementCounts.lineargradient ?? 0) + (elementCounts.radialgradient ?? 0);
  counts.mask = elementCounts.mask ?? 0;
  counts.clipPath = elementCounts.clippath ?? 0;
  counts.filter = elementCounts.filter ?? 0;
  return counts;
}

function pathFromD(id: string, d: string, fillRule: string): GeometryPath | null {
  try {
    const segments = parseSvgPath(d);
    if (segments.length === 0) return null;
    return {
      id,
      segments,
      fillRule: fillRule === "evenodd" ? "evenodd" : "nonzero",
    };
  } catch {
    return null;
  }
}

type BoundsAcc = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

function expand(
  acc: BoundsAcc,
  x: number,
  y: number,
  w = 0,
  h = 0,
): void {
  if (![x, y, w, h].every(Number.isFinite)) return;
  acc.minX = Math.min(acc.minX, x);
  acc.minY = Math.min(acc.minY, y);
  acc.maxX = Math.max(acc.maxX, x + w);
  acc.maxY = Math.max(acc.maxY, y + h);
}

function expandPoint(acc: BoundsAcc, x: number, y: number): void {
  expand(acc, x, y, 0, 0);
}

function expandPathBounds(acc: BoundsAcc, path: GeometryPath): void {
  // Prefer measurePath (structured) then fall back to bounds().
  const measured = measurePath(path);
  const bx = measured.find((m) => m.name === "boundsX")?.value;
  const by = measured.find((m) => m.name === "boundsY")?.value;
  const bw = measured.find((m) => m.name === "boundsWidth")?.value;
  const bh = measured.find((m) => m.name === "boundsHeight")?.value;
  if (
    bx !== null &&
    bx !== undefined &&
    by !== null &&
    by !== undefined &&
    bw !== null &&
    bw !== undefined &&
    bh !== null &&
    bh !== undefined
  ) {
    expand(acc, bx, by, bw, bh);
    return;
  }
  const b = bounds(path);
  expand(acc, b.x, b.y, b.width, b.height);
}

function shapeBounds(el: Element, acc: BoundsAcc, pathIndex: { n: number }): void {
  const tag = localName(el);
  switch (tag) {
    case "rect": {
      expand(
        acc,
        attrNumber(el, "x", 0),
        attrNumber(el, "y", 0),
        attrNumber(el, "width"),
        attrNumber(el, "height"),
      );
      break;
    }
    case "circle": {
      const cx = attrNumber(el, "cx", 0);
      const cy = attrNumber(el, "cy", 0);
      const r = attrNumber(el, "r");
      expand(acc, cx - r, cy - r, r * 2, r * 2);
      break;
    }
    case "ellipse": {
      const cx = attrNumber(el, "cx", 0);
      const cy = attrNumber(el, "cy", 0);
      const rx = attrNumber(el, "rx");
      const ry = attrNumber(el, "ry");
      expand(acc, cx - rx, cy - ry, rx * 2, ry * 2);
      break;
    }
    case "line": {
      const x1 = attrNumber(el, "x1", 0);
      const y1 = attrNumber(el, "y1", 0);
      const x2 = attrNumber(el, "x2", 0);
      const y2 = attrNumber(el, "y2", 0);
      expandPoint(acc, x1, y1);
      expandPoint(acc, x2, y2);
      break;
    }
    case "polyline":
    case "polygon": {
      for (const [x, y] of parsePoints(el.getAttribute("points"))) {
        expandPoint(acc, x, y);
      }
      break;
    }
    case "path": {
      const d = el.getAttribute("d");
      if (!d) break;
      const fillRule =
        el.getAttribute("fill-rule") ??
        el.getAttribute("fillRule") ??
        "nonzero";
      const id = el.getAttribute("id") ?? `path-${pathIndex.n++}`;
      const path = pathFromD(id, d, fillRule);
      if (path) expandPathBounds(acc, path);
      break;
    }
    default:
      break;
  }
}

function computeVisualBounds(
  root: Element,
): { x: number; y: number; width: number; height: number } | undefined {
  const acc: BoundsAcc = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };
  const pathIndex = { n: 0 };

  const walk = (el: Element): void => {
    shapeBounds(el, acc, pathIndex);
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };

  walk(root);

  if (
    !Number.isFinite(acc.minX) ||
    !Number.isFinite(acc.minY) ||
    !Number.isFinite(acc.maxX) ||
    !Number.isFinite(acc.maxY)
  ) {
    return undefined;
  }

  return {
    x: acc.minX,
    y: acc.minY,
    width: acc.maxX - acc.minX,
    height: acc.maxY - acc.minY,
  };
}

function collectColorsAndFonts(root: Element): {
  colors: string[];
  fonts: string[];
} {
  const colors: string[] = [];
  const fonts: string[] = [];

  const walk = (el: Element): void => {
    const style = readStyleMap(el.getAttribute("style"));
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (!attr) continue;
        const name = attr.name.toLowerCase();
        if (COLOR_ATTRS.has(name)) {
          pushUnique(colors, attr.value);
        }
        if (name === "font-family") {
          const value = attr.value.trim();
          if (value.length > 0 && !fonts.includes(value)) {
            fonts.push(value);
          }
        }
      }
    }
    for (const key of ["fill", "stroke", "stop-color"] as const) {
      const fromStyle = style.get(key);
      if (fromStyle) pushUnique(colors, fromStyle);
    }
    const fontFamily = style.get("font-family");
    if (fontFamily) {
      const value = fontFamily.trim();
      if (value.length > 0 && !fonts.includes(value)) {
        fonts.push(value);
      }
    }

    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };

  walk(root);
  colors.sort((a, b) => a.localeCompare(b));
  fonts.sort((a, b) => a.localeCompare(b));
  return { colors, fonts };
}

function hasScripts(root: Element): boolean {
  let found = false;
  const walk = (el: Element): void => {
    if (found) return;
    if (localName(el) === "script") {
      found = true;
      return;
    }
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (attr && /^on/i.test(attr.name)) {
          found = true;
          return;
        }
      }
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return found;
}

function hasExternalHref(root: Element): boolean {
  let found = false;
  const walk = (el: Element): void => {
    if (found) return;
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (!attr) continue;
        const name = attr.name.toLowerCase();
        if (name === "href" || name === "xlink:href" || name.endsWith(":href")) {
          const value = attr.value.trim().toLowerCase();
          if (
            value.startsWith("http://") ||
            value.startsWith("https://") ||
            value.startsWith("file:")
          ) {
            found = true;
            return;
          }
        }
      }
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return found;
}

function hasEmbeddedRaster(root: Element, elementCounts: SvgElementCounts): boolean {
  if (elementCounts.image > 0) return true;
  let found = false;
  const walk = (el: Element): void => {
    if (found) return;
    const attrs = el.attributes;
    if (attrs) {
      for (let i = 0; i < attrs.length; i++) {
        const attr = attrs.item(i);
        if (attr && /data:image\//i.test(attr.value)) {
          found = true;
          return;
        }
      }
    }
    const children = el.childNodes;
    for (let i = 0; i < children.length; i++) {
      const child = children.item(i);
      if (child && child.nodeType === 1) {
        walk(child as Element);
      }
    }
  };
  walk(root);
  return found;
}

/**
 * Inspect a normalized SVG for geometry, color, and production-safety signals.
 *
 * Structure always comes from `@motif/svg-document` (DOM) and the source-document
 * path parser (`@motif/geometry`). When the motif-svg binary is present, anchors,
 * extrema, and ink bounds prefer the resolved usvg scene instead.
 */
export function inspectSvg(svg: string): SvgInspection {
  const normalized = normalizeSvg(svg);
  const doc: SvgDocument = parseSvg(normalized.svg);
  const root = doc.dom.documentElement;
  if (!root) {
    throw new Error("inspectSvg: document has no root");
  }

  const census = inspectDocument(doc);
  const elementCounts = countsFromCensus(census.elementCounts);
  const { colors, fonts } = collectColorsAndFonts(root);
  const sourceVisualBounds = computeVisualBounds(root);

  const base: SvgInspection = {
    width: normalized.width,
    height: normalized.height,
    ...(normalized.viewBox !== undefined ? { viewBox: normalized.viewBox } : {}),
    hash: normalized.hash,
    colors,
    fonts,
    hasText: elementCounts.text > 0 || elementCounts.tspan > 0,
    hasEmbeddedRaster: hasEmbeddedRaster(root, elementCounts),
    hasExternalReferences: hasExternalHref(root),
    hasGradients: elementCounts.gradient > 0,
    hasMasks: elementCounts.mask > 0 || elementCounts.clipPath > 0,
    hasFilters: elementCounts.filter > 0,
    hasScripts: hasScripts(root),
    elementCounts,
    ...(sourceVisualBounds !== undefined
      ? { visualBounds: sourceVisualBounds, sourceVisualBounds }
      : {}),
  };

  if (resolveMotifSvgBinary() === undefined) {
    return base;
  }

  try {
    const resolved = motifSvgResolved(normalized.svg);
    const anchors = resolved.nodes.flatMap((node) => node.anchors);
    const extrema = resolved.nodes.flatMap((node) => node.extrema);
    const inkBounds = resolved.inkBounds;
    return {
      ...base,
      ...(inkBounds !== null
        ? { visualBounds: inkBounds, inkBounds }
        : { inkBounds: null }),
      anchors,
      extrema,
      nodes: resolved.nodes.map((node) => ({
        id: node.id,
        tag: node.tag,
        anchors: node.anchors,
        extrema: node.extrema,
        bounds: node.bounds,
      })),
    };
  } catch {
    // Binary present but resolve failed: keep the source-document parser result.
    return base;
  }
}
