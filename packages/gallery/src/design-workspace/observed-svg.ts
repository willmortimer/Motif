/** Element counts from the rendered SVG tree (observed geometry, not authored intent). */
export type ObservedSvgElementCounts = Record<string, number>;

export interface ObservedSvgSummary {
  width: number | null;
  height: number | null;
  viewBox: readonly [number, number, number, number] | null;
  elementCounts: ObservedSvgElementCounts;
  totalElements: number;
}

const TRACKED_LOCAL_NAMES = [
  "circle",
  "clipPath",
  "defs",
  "ellipse",
  "g",
  "image",
  "line",
  "linearGradient",
  "mask",
  "path",
  "polygon",
  "polyline",
  "radialGradient",
  "rect",
  "svg",
  "text",
  "tspan",
  "use",
] as const;

/**
 * Parse rendered SVG markup with the browser DOM and summarize observable structure.
 */
export function summarizeObservedSvg(svg: string): ObservedSvgSummary {
  if (typeof DOMParser === "undefined") {
    return emptySummary();
  }
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") {
    return emptySummary();
  }
  const { width, height, viewBox } = readSvgMetrics(root);
  const elementCounts = countTrackedElements(root);
  const totalElements = Object.values(elementCounts).reduce(
    (sum, count) => sum + count,
    0,
  );
  return {
    width,
    height,
    viewBox,
    elementCounts,
    totalElements,
  };
}

export function readSvgMetrics(root: Element): {
  width: number | null;
  height: number | null;
  viewBox: readonly [number, number, number, number] | null;
} {
  const width = parseLengthAttr(root.getAttribute("width"));
  const height = parseLengthAttr(root.getAttribute("height"));
  const viewBox = parseViewBox(root.getAttribute("viewBox"));
  return { width, height, viewBox };
}

export function countTrackedElements(root: Element): ObservedSvgElementCounts {
  const counts: ObservedSvgElementCounts = {};
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  let current: Node | null = walker.currentNode;
  while (current !== null) {
    if (current instanceof Element) {
      const name = current.localName.toLowerCase();
      if (
        TRACKED_LOCAL_NAMES.includes(
          name as (typeof TRACKED_LOCAL_NAMES)[number],
        )
      ) {
        counts[name] = (counts[name] ?? 0) + 1;
      }
    }
    current = walker.nextNode();
  }
  return counts;
}

function parseLengthAttr(value: string | null): number | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseViewBox(
  value: string | null,
): readonly [number, number, number, number] | null {
  if (value === null) {
    return null;
  }
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function emptySummary(): ObservedSvgSummary {
  return {
    width: null,
    height: null,
    viewBox: null,
    elementCounts: {},
    totalElements: 0,
  };
}