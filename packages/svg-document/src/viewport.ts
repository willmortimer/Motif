import type { Element, Node } from "@xmldom/xmldom";

import {
  SvgUnsupportedUnitError,
  type SvgDiagnostic,
  type SvgViewport,
} from "./types.ts";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Length units that are rejected (not treated as raw pixels). */
const UNSUPPORTED_UNITS = new Set([
  "%",
  "in",
  "cm",
  "mm",
  "pt",
  "pc",
  "em",
  "ex",
  "ch",
  "rem",
  "vw",
  "vh",
  "vmin",
  "vmax",
  "Q",
]);

/**
 * Parse an SVG length attribute.
 * Unitless and `px` resolve to pixels. Percentages and physical units throw.
 */
export function parseSvgLength(
  value: string | null | undefined,
  attribute: string,
): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const match = trimmed.match(
    /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*([a-zA-Z%]*)$/,
  );
  if (!match) {
    return undefined;
  }

  const numeric = Number.parseFloat(match[1]!);
  if (!Number.isFinite(numeric)) {
    return undefined;
  }

  const unit = match[2] ?? "";
  if (unit === "" || unit.toLowerCase() === "px") {
    return numeric;
  }

  if (UNSUPPORTED_UNITS.has(unit) || UNSUPPORTED_UNITS.has(unit.toLowerCase())) {
    throw new SvgUnsupportedUnitError(attribute, unit);
  }

  // Unknown unit: treat as unsupported rather than silent pixels.
  throw new SvgUnsupportedUnitError(attribute, unit);
}

/**
 * Parse a viewBox attribute into `[minX, minY, width, height]`.
 * Preserves nonzero origins (e.g. `-512 -512 1024 1024`).
 */
export function parseViewBox(
  value: string | null | undefined,
): [number, number, number, number] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .filter((part) => part.length > 0)
    .map((part) => Number.parseFloat(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function getAttr(el: Element, name: string): string | null {
  if (el.hasAttribute(name)) {
    return el.getAttribute(name);
  }
  // xlink:href style — AttributeNS lookup when needed by callers.
  return null;
}

/**
 * Resolve viewport pixels from width/height attributes and/or viewBox.
 *
 * width/height attributes are viewport pixels; viewBox is user space.
 * If `width="256"` and `viewBox="-512 -512 1024 1024"`, result width is 256
 * and viewBox is `[-512, -512, 1024, 1024]` — the viewBox origin is never
 * collapsed to 0.
 *
 * When width or height is missing, the corresponding viewBox extent is used
 * as a fallback (viewBox[2] / viewBox[3]), matching renderer normalize behavior.
 */
export function resolveViewport(
  el: Element,
  diagnostics: SvgDiagnostic[] = [],
): SvgViewport {
  const widthAttr = getAttr(el, "width");
  const heightAttr = getAttr(el, "height");
  const viewBoxAttr = getAttr(el, "viewBox");
  const viewBox = parseViewBox(viewBoxAttr);

  let width: number | undefined;
  let height: number | undefined;

  try {
    width = parseSvgLength(widthAttr, "width");
  } catch (err) {
    if (err instanceof SvgUnsupportedUnitError) {
      diagnostics.push({
        severity: "error",
        code: err.code,
        message: err.message,
        path: describeElementPath(el),
      });
      throw err;
    }
    throw err;
  }

  try {
    height = parseSvgLength(heightAttr, "height");
  } catch (err) {
    if (err instanceof SvgUnsupportedUnitError) {
      diagnostics.push({
        severity: "error",
        code: err.code,
        message: err.message,
        path: describeElementPath(el),
      });
      throw err;
    }
    throw err;
  }

  if ((width === undefined || height === undefined) && viewBox !== undefined) {
    width ??= viewBox[2];
    height ??= viewBox[3];
  }

  if (width === undefined || height === undefined) {
    const message = "SVG must declare width/height or a viewBox";
    diagnostics.push({
      severity: "error",
      code: "svg_missing_viewport",
      message,
      path: describeElementPath(el),
    });
    throw new Error(message);
  }

  const result: SvgViewport = { width, height };
  if (viewBox !== undefined) {
    result.viewBox = viewBox;
  }
  return result;
}

/** Best-effort path string for diagnostics (local names only). */
export function describeElementPath(el: Element): string {
  const parts: string[] = [];
  let current: Node | null = el;
  while (current && current.nodeType === 1) {
    const element = current as Element;
    const name = element.localName ?? element.nodeName;
    parts.push(name);
    current = current.parentNode;
  }
  return parts.reverse().join("/");
}

export { SVG_NS };
