import type { Element } from "@xmldom/xmldom";

import {
  parseSvg,
  parseViewBox,
  resolveViewport,
  serializeSvg,
  type SvgDocument,
} from "@motif/svg-document";

export type EmbedPolicy = "canvas" | "ink" | "optical";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EmbedSymbolOptions {
  /** Destination slot on the board. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** How source coordinates map into the slot. */
  policy: EmbedPolicy;
  /**
   * Prefix applied to every id (and url(#id) / href="#id" refs) so two symbols
   * with the same local ids do not collide on a board.
   */
  idNamespace: string;
  /** Optional ink bounds override (user units). Defaults to estimated ink or canvas. */
  inkBounds?: Rect;
  /** Optical nudge in source user units (applied for `optical` policy). */
  opticalOffset?: { x: number; y: number };
}

const PAINT_NONE = new Set(["none", "transparent"]);

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
}

function walkElements(root: Element, visit: (el: Element) => void): void {
  visit(root);
  const children = root.childNodes;
  for (let i = 0; i < children.length; i++) {
    const child = children.item(i);
    if (child && child.nodeType === 1) {
      walkElements(child as Element, visit);
    }
  }
}

function rewriteRefValue(value: string, prefix: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith("#")) {
    return `#${prefix}${trimmed.slice(1)}`;
  }
  const urlMatch = trimmed.match(/^url\(\s*#([^)]+?)\s*\)$/i);
  if (urlMatch) {
    return `url(#${prefix}${urlMatch[1]})`;
  }
  return value;
}

/**
 * Prefix all `id` attributes and rewrite internal `#id` / `url(#id)` references.
 */
export function namespaceIds(svg: string, prefix: string): string {
  if (prefix.length === 0) {
    return svg;
  }
  const doc = parseSvg(svg);
  namespaceIdsInDocument(doc, prefix);
  return serializeSvg(doc);
}

export function namespaceIdsInDocument(doc: SvgDocument, prefix: string): void {
  const root = doc.dom.documentElement;
  if (!root || prefix.length === 0) {
    return;
  }

  walkElements(root, (el) => {
    const id = el.getAttribute("id");
    if (id) {
      el.setAttribute("id", `${prefix}${id}`);
    }

    const attrs = el.attributes;
    if (!attrs) {
      return;
    }
    for (let i = 0; i < attrs.length; i++) {
      const attr = attrs.item(i);
      if (!attr) continue;
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (
        name === "href" ||
        name === "xlink:href" ||
        name.endsWith(":href") ||
        name === "fill" ||
        name === "stroke" ||
        name === "filter" ||
        name === "mask" ||
        name === "clip-path" ||
        name === "marker-start" ||
        name === "marker-mid" ||
        name === "marker-end" ||
        name === "style"
      ) {
        if (name === "style") {
          el.setAttribute(
            attr.name,
            value.replace(/url\(\s*#([^)]+?)\s*\)/gi, (_m, id: string) => {
              return `url(#${prefix}${id})`;
            }),
          );
        } else {
          el.setAttribute(attr.name, rewriteRefValue(value, prefix));
        }
      }
    }
  });
}

function estimateInkBounds(root: Element): Rect | undefined {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const expand = (x: number, y: number, w = 0, h = 0): void => {
    if (![x, y, w, h].every(Number.isFinite)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  };

  walkElements(root, (el) => {
    const name = localName(el);
    if (name === "rect") {
      expand(
        Number(el.getAttribute("x") ?? 0),
        Number(el.getAttribute("y") ?? 0),
        Number(el.getAttribute("width")),
        Number(el.getAttribute("height")),
      );
    } else if (name === "circle") {
      const cx = Number(el.getAttribute("cx") ?? 0);
      const cy = Number(el.getAttribute("cy") ?? 0);
      const r = Number(el.getAttribute("r"));
      expand(cx - r, cy - r, r * 2, r * 2);
    } else if (name === "ellipse") {
      const cx = Number(el.getAttribute("cx") ?? 0);
      const cy = Number(el.getAttribute("cy") ?? 0);
      const rx = Number(el.getAttribute("rx"));
      const ry = Number(el.getAttribute("ry"));
      expand(cx - rx, cy - ry, rx * 2, ry * 2);
    } else if (name === "path") {
      const d = el.getAttribute("d") ?? "";
      for (const match of d.matchAll(/([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g)) {
        // Rough path bounds from numeric tokens (pairs approximated).
        const n = Number(match[1]);
        if (Number.isFinite(n)) {
          expand(n, n, 0, 0);
        }
      }
    }
  });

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

function canvasViewBox(root: Element): [number, number, number, number] {
  const raw = root.getAttribute("viewBox");
  const parsed = parseViewBox(raw);
  if (parsed) {
    return parsed;
  }
  const viewport = resolveViewport(root);
  return [0, 0, viewport.width, viewport.height];
}

function resolveEmbedViewBox(
  root: Element,
  options: EmbedSymbolOptions,
): [number, number, number, number] {
  const canvas = canvasViewBox(root);
  if (options.policy === "canvas") {
    return canvas;
  }

  const ink = options.inkBounds ?? estimateInkBounds(root) ?? {
    x: canvas[0],
    y: canvas[1],
    width: canvas[2],
    height: canvas[3],
  };

  if (options.policy === "ink") {
    return [ink.x, ink.y, ink.width, ink.height];
  }

  const ox = options.opticalOffset?.x ?? 0;
  const oy = options.opticalOffset?.y ?? 0;
  return [ink.x - ox, ink.y - oy, ink.width, ink.height];
}

function innerMarkup(doc: SvgDocument): string {
  const full = serializeSvg(doc);
  const openEnd = full.indexOf(">");
  const closeStart = full.lastIndexOf("</svg>");
  if (openEnd === -1 || closeStart === -1 || closeStart <= openEnd) {
    return "";
  }
  return full.slice(openEnd + 1, closeStart);
}

/**
 * Embed a symbol SVG into a board slot with a declared alignment policy.
 * Returns a nested `<svg>` fragment (not a full document). Ids are namespaced.
 */
export function embedSymbol(
  symbolSvg: string,
  options: EmbedSymbolOptions,
): string {
  const prefix =
    options.idNamespace.endsWith("-") || options.idNamespace.length === 0
      ? options.idNamespace
      : `${options.idNamespace}-`;

  const doc = parseSvg(symbolSvg);
  namespaceIdsInDocument(doc, prefix);
  const root = doc.dom.documentElement;
  if (!root) {
    throw new Error("embedSymbol: symbol has no root element");
  }

  const viewBox = resolveEmbedViewBox(root, options);
  const inner = innerMarkup(doc);
  const vb = viewBox.map((n) => formatNumber(n)).join(" ");

  return `<svg x="${formatNumber(options.x)}" y="${formatNumber(options.y)}" width="${formatNumber(options.width)}" height="${formatNumber(options.height)}" viewBox="${vb}" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) {
    return "0";
  }
  // Trim noisy floats while staying deterministic.
  return String(Number(n.toFixed(6)));
}

function isPreservedPaint(value: string | null): boolean {
  if (value === null) {
    return false;
  }
  const trimmed = value.trim().toLowerCase();
  if (PAINT_NONE.has(trimmed)) {
    return true;
  }
  if (trimmed.startsWith("url(")) {
    return true;
  }
  return false;
}

/**
 * Convert paints to a single ink color while preserving holes.
 * `fill="none"` / `transparent` stay empty; `fill-rule` and compound paths are kept.
 */
export function toMonochrome(svg: string, color: string): string {
  const doc = parseSvg(svg);
  const root = doc.dom.documentElement;
  if (!root) {
    return svg;
  }

  walkElements(root, (el) => {
    const fill = el.getAttribute("fill");
    if (fill !== null && !isPreservedPaint(fill)) {
      el.setAttribute("fill", color);
    }

    const stroke = el.getAttribute("stroke");
    if (stroke !== null && !isPreservedPaint(stroke)) {
      el.setAttribute("stroke", color);
    }

    const style = el.getAttribute("style");
    if (style) {
      const next = style
        .replace(/(^|;)\s*fill\s*:\s*([^;]+)/gi, (full, sep: string, value: string) => {
          if (isPreservedPaint(value)) {
            return full;
          }
          return `${sep}fill:${color}`;
        })
        .replace(/(^|;)\s*stroke\s*:\s*([^;]+)/gi, (full, sep: string, value: string) => {
          if (isPreservedPaint(value)) {
            return full;
          }
          return `${sep}stroke:${color}`;
        });
      el.setAttribute("style", next);
    }

    // stop-color on gradients
    if (localName(el) === "stop") {
      const stop = el.getAttribute("stop-color");
      if (stop !== null && !isPreservedPaint(stop)) {
        el.setAttribute("stop-color", color);
      }
    }
  });

  return serializeSvg(doc);
}
