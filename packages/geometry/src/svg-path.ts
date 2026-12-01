import type { GeometryPath, PathSegment, Point } from "./types.js";

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0";
  // Trim trailing zeros for stable, compact SVG.
  const s = n.toFixed(6);
  return s.replace(/\.?0+$/, "");
}

function pt([x, y]: Point): string {
  return `${fmt(x)} ${fmt(y)}`;
}

function segmentToD(seg: PathSegment): string {
  switch (seg.type) {
    case "move":
      return `M ${pt(seg.to)}`;
    case "line":
      return `L ${pt(seg.to)}`;
    case "quadratic":
      return `Q ${pt(seg.control)} ${pt(seg.to)}`;
    case "cubic":
      return `C ${pt(seg.control1)} ${pt(seg.control2)} ${pt(seg.to)}`;
    case "arc":
      return `A ${fmt(seg.radii[0])} ${fmt(seg.radii[1])} ${fmt(seg.rotation)} ${
        seg.largeArc ? 1 : 0
      } ${seg.sweep ? 1 : 0} ${pt(seg.to)}`;
    case "close":
      return "Z";
  }
}

/** Serialize a portable path to an SVG path `d` string. Arcs use `A`; close uses `Z`. */
export function pathToSvgD(path: GeometryPath): string {
  return path.segments.map(segmentToD).join(" ");
}
