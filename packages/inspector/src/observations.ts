import type { Element } from "@xmldom/xmldom";

import {
  measurePath,
  parseSvgPath,
  type GeometryPath,
  type MeasuredValue,
  type PathSegment,
  type Point,
} from "@motif/geometry";
import {
  parseSvg,
  resolveViewport,
  type SvgDocument,
} from "@motif/svg-document";

/** Structured measurement with method / unit / tolerance / certainty. */
export interface ObservationMeasurement extends MeasuredValue {
  /** Path id or generated path-N key. */
  pathId?: string;
  /** Optional point associated with an anchor / extremum measurement. */
  point?: Point;
  kind?: "path-metric" | "anchor" | "extremum";
}

export interface ObservationDiagnostic {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
  path?: string;
}

export interface ObservationResult {
  measurements: ObservationMeasurement[];
  diagnostics: ObservationDiagnostic[];
  /** SVG overlay marking path anchors and curve extrema in user space. */
  overlaySvg: string;
}

/** Optional resolved usvg geometry (root SVG user space) for overlays. */
export interface ResolvedObservationGeometry {
  anchors: Point[];
  extrema: Point[];
}

function localName(el: Element): string {
  return (el.localName ?? el.nodeName).toLowerCase();
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function quadAt(p0: Point, p1: Point, p2: Point, t: number): Point {
  return lerp(lerp(p0, p1, t), lerp(p1, p2, t), t);
}

function cubicAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  return lerp(lerp(a, b, t), lerp(b, c, t), t);
}

function quadRoots(a: number, b: number, c: number): number[] {
  const roots: number[] = [];
  const push = (t: number) => {
    if (t > 0 && t < 1 && Number.isFinite(t)) roots.push(t);
  };
  if (Math.abs(a) < 1e-14) {
    if (Math.abs(b) > 1e-14) push(-c / b);
    return roots;
  }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return roots;
  const s = Math.sqrt(disc);
  push((-b - s) / (2 * a));
  push((-b + s) / (2 * a));
  return roots;
}

function quadraticExtrema(p0: Point, p1: Point, p2: Point): Point[] {
  const pts: Point[] = [];
  for (let axis = 0; axis < 2; axis++) {
    const a = p0[axis]! - 2 * p1[axis]! + p2[axis]!;
    const b = p1[axis]! - p0[axis]!;
    if (Math.abs(a) > 1e-14) {
      const t = -b / a;
      if (t > 0 && t < 1) pts.push(quadAt(p0, p1, p2, t));
    }
  }
  return pts;
}

function cubicExtrema(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const pts: Point[] = [];
  for (let axis = 0; axis < 2; axis++) {
    const a0 = p0[axis]!;
    const a1 = p1[axis]!;
    const a2 = p2[axis]!;
    const a3 = p3[axis]!;
    const A = -a0 + 3 * a1 - 3 * a2 + a3;
    const B = 2 * a0 - 4 * a1 + 2 * a2;
    const C = -a0 + a1;
    for (const t of quadRoots(A, B, C)) {
      pts.push(cubicAt(p0, p1, p2, p3, t));
    }
  }
  return pts;
}

function collectAnchorsAndExtrema(segments: PathSegment[]): {
  anchors: Point[];
  extrema: Point[];
} {
  const anchors: Point[] = [];
  const extrema: Point[] = [];
  let cursor: Point | null = null;

  for (const seg of segments) {
    switch (seg.type) {
      case "move":
        anchors.push(seg.to);
        cursor = seg.to;
        break;
      case "line":
        anchors.push(seg.to);
        cursor = seg.to;
        break;
      case "quadratic":
        if (cursor) {
          extrema.push(...quadraticExtrema(cursor, seg.control, seg.to));
        }
        anchors.push(seg.to);
        cursor = seg.to;
        break;
      case "cubic":
        if (cursor) {
          extrema.push(
            ...cubicExtrema(cursor, seg.control1, seg.control2, seg.to),
          );
        }
        anchors.push(seg.to);
        cursor = seg.to;
        break;
      case "arc":
        anchors.push(seg.to);
        cursor = seg.to;
        break;
      case "close":
        break;
    }
  }

  return { anchors, extrema };
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  const s = n.toFixed(4);
  return s.replace(/\.?0+$/, "");
}

function markerCircle(x: number, y: number, r: number, fill: string): string {
  return `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${fmt(r)}" fill="${fill}" stroke="none"/>`;
}

function buildOverlaySvg(
  width: number,
  height: number,
  viewBox: [number, number, number, number] | undefined,
  anchors: Point[],
  extrema: Point[],
): string {
  const vb =
    viewBox !== undefined
      ? viewBox
      : ([0, 0, width, height] as [number, number, number, number]);
  const scale = Math.max(vb[2], vb[3], 1);
  const anchorR = scale * 0.012;
  const extremumR = scale * 0.016;
  const parts: string[] = [];
  for (const [x, y] of anchors) {
    parts.push(markerCircle(x, y, anchorR, "#2563eb"));
  }
  for (const [x, y] of extrema) {
    parts.push(markerCircle(x, y, extremumR, "#dc2626"));
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vb.join(" ")}">${parts.join("")}</svg>`;
}

function pathFromElement(
  el: Element,
  generatedId: string,
): GeometryPath | null {
  const d = el.getAttribute("d");
  if (!d) return null;
  try {
    const segments = parseSvgPath(d);
    if (segments.length === 0) return null;
    const fillRule =
      el.getAttribute("fill-rule") ??
      el.getAttribute("fillRule") ??
      "nonzero";
    return {
      id: el.getAttribute("id") ?? generatedId,
      segments,
      fillRule: fillRule === "evenodd" ? "evenodd" : "nonzero",
    };
  } catch {
    return null;
  }
}

/**
 * Build structured geometry observations and an SVG overlay for path anchors
 * and curve extrema. Measurements come from `@motif/geometry` `measurePath`
 * (never labels fixed samples as exact).
 *
 * When `resolved` is provided (from motif-svg / inspectSvg), overlays and
 * anchor/extremum markers use those root-user-space coordinates instead of the
 * untransformed source path parser points.
 */
export function buildObservations(
  svg: string,
  options?: { resolved?: ResolvedObservationGeometry },
): ObservationResult {
  const diagnostics: ObservationDiagnostic[] = [];
  const measurements: ObservationMeasurement[] = [];
  const allAnchors: Point[] = [];
  const allExtrema: Point[] = [];
  const preferResolved = options?.resolved !== undefined;

  let doc: SvgDocument;
  try {
    doc = parseSvg(svg);
  } catch (err) {
    diagnostics.push({
      severity: "error",
      code: "svg_parse_failed",
      message: err instanceof Error ? err.message : "Failed to parse SVG",
    });
    return {
      measurements,
      diagnostics,
      overlaySvg: `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>`,
    };
  }

  const root = doc.dom.documentElement;
  if (!root) {
    diagnostics.push({
      severity: "error",
      code: "svg_missing_root",
      message: "SVG document has no root element",
    });
    return {
      measurements,
      diagnostics,
      overlaySvg: `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>`,
    };
  }

  let width = 0;
  let height = 0;
  let viewBox: [number, number, number, number] | undefined;
  try {
    const viewport = resolveViewport(root);
    width = viewport.width;
    height = viewport.height;
    viewBox = viewport.viewBox;
  } catch (err) {
    diagnostics.push({
      severity: "warning",
      code: "svg_viewport_unresolved",
      message:
        err instanceof Error ? err.message : "Could not resolve SVG viewport",
    });
  }

  let pathIndex = 0;
  const walk = (el: Element): void => {
    if (localName(el) === "path") {
      const generatedId = `path-${pathIndex++}`;
      const path = pathFromElement(el, generatedId);
      if (!path) {
        diagnostics.push({
          severity: "warning",
          code: "path_parse_failed",
          message: `Could not parse path d for ${generatedId}`,
          path: generatedId,
        });
      } else {
        const rows = measurePath(path);
        for (const row of rows) {
          // Refuse to promote sampled approximations to exact.
          const certainty =
            row.method === "sampled" && row.certainty === "exact"
              ? "tolerance"
              : row.certainty;
          const measurement: ObservationMeasurement = {
            ...row,
            certainty,
            pathId: path.id,
            kind: "path-metric",
          };
          measurements.push(measurement);
        }

        if (!preferResolved) {
          const { anchors, extrema } = collectAnchorsAndExtrema(path.segments);
          allAnchors.push(...anchors);
          allExtrema.push(...extrema);

          for (const [i, point] of anchors.entries()) {
            measurements.push({
              name: `anchor-${i}`,
              value: point[0],
              unit: "user",
              method: "analytic",
              tolerance: null,
              certainty: "exact",
              pathId: path.id,
              point,
              kind: "anchor",
            });
          }
          for (const [i, point] of extrema.entries()) {
            measurements.push({
              name: `extremum-${i}`,
              value: point[1],
              unit: "user",
              method: "derivative-roots",
              tolerance: null,
              certainty: "exact",
              pathId: path.id,
              point,
              kind: "extremum",
            });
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

  if (pathIndex === 0) {
    diagnostics.push({
      severity: "info",
      code: "no_paths",
      message: "SVG contains no path elements to observe",
    });
  }

  let overlayAnchors = allAnchors;
  let overlayExtrema = allExtrema;
  if (options?.resolved !== undefined) {
    overlayAnchors = options.resolved.anchors;
    overlayExtrema = options.resolved.extrema;
    for (const [i, point] of overlayAnchors.entries()) {
      measurements.push({
        name: `anchor-${i}`,
        value: point[0],
        unit: "user",
        method: "analytic",
        tolerance: null,
        certainty: "exact",
        point,
        kind: "anchor",
      });
    }
    for (const [i, point] of overlayExtrema.entries()) {
      measurements.push({
        name: `extremum-${i}`,
        value: point[1],
        unit: "user",
        method: "derivative-roots",
        tolerance: null,
        certainty: "exact",
        point,
        kind: "extremum",
      });
    }
  }

  return {
    measurements,
    diagnostics,
    overlaySvg: buildOverlaySvg(
      width,
      height,
      viewBox,
      overlayAnchors,
      overlayExtrema,
    ),
  };
}
