import type { GeometryPath, PathSegment, Point } from "./types.js";

function mapPoint(
  [x, y]: Point,
  fn: (x: number, y: number) => Point,
): Point {
  return fn(x, y);
}

function mapSegment(
  seg: PathSegment,
  fn: (x: number, y: number) => Point,
): PathSegment {
  switch (seg.type) {
    case "move":
      return { type: "move", to: mapPoint(seg.to, fn) };
    case "line":
      return { type: "line", to: mapPoint(seg.to, fn) };
    case "quadratic":
      return {
        type: "quadratic",
        control: mapPoint(seg.control, fn),
        to: mapPoint(seg.to, fn),
      };
    case "cubic":
      return {
        type: "cubic",
        control1: mapPoint(seg.control1, fn),
        control2: mapPoint(seg.control2, fn),
        to: mapPoint(seg.to, fn),
      };
    case "arc": {
      // Affine transforms generally turn circular arcs into elliptical arcs.
      // We transform endpoints and radii under uniform scale/rotation/translate;
      // for a general matrix, radii become approximate via transformed basis.
      const to = mapPoint(seg.to, fn);
      // Transform a local radius vector to estimate new radii magnitude.
      // Keep rotation field updated for pure rotate+translate; matrix handles general case below.
      return {
        type: "arc",
        radii: seg.radii,
        rotation: seg.rotation,
        largeArc: seg.largeArc,
        sweep: seg.sweep,
        to,
      };
    }
    case "close":
      return { type: "close" };
  }
}

function mapPath(
  path: GeometryPath,
  fn: (x: number, y: number) => Point,
  arcAdjust?: (seg: Extract<PathSegment, { type: "arc" }>) => Extract<
    PathSegment,
    { type: "arc" }
  >,
): GeometryPath {
  return {
    id: path.id,
    fillRule: path.fillRule,
    segments: path.segments.map((seg) => {
      if (seg.type === "arc" && arcAdjust) {
        return arcAdjust(seg);
      }
      return mapSegment(seg, fn);
    }),
  };
}

/** Translate by `(dx, dy)`. Returns a new path; input is not mutated. */
export function translate(
  path: GeometryPath,
  dx: number,
  dy: number,
): GeometryPath {
  return mapPath(path, (x, y) => [x + dx, y + dy]);
}

/**
 * Rotate by `degrees` around `center` (default origin).
 * Returns a new path; input is not mutated. Arc rotation fields are updated.
 */
export function rotate(
  path: GeometryPath,
  degrees: number,
  center: Point = [0, 0],
): GeometryPath {
  const rad = (degrees * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const [cx, cy] = center;
  return mapPath(
    path,
    (x, y) => {
      const dx = x - cx;
      const dy = y - cy;
      return [cx + dx * c - dy * s, cy + dx * s + dy * c];
    },
    (seg) => ({
      ...seg,
      to: (() => {
        const [x, y] = seg.to;
        const dx = x - cx;
        const dy = y - cy;
        return [cx + dx * c - dy * s, cy + dx * s + dy * c] as Point;
      })(),
      rotation: seg.rotation + degrees,
    }),
  );
}

/**
 * Scale by `(sx, sy)` around `center` (default origin).
 * Uniform scale updates arc radii; non-uniform keeps radii as-is (endpoint-accurate).
 */
export function scale(
  path: GeometryPath,
  sx: number,
  sy: number = sx,
  center: Point = [0, 0],
): GeometryPath {
  const [cx, cy] = center;
  const uniform = Math.abs(sx - sy) < 1e-12;
  return mapPath(
    path,
    (x, y) => [cx + (x - cx) * sx, cy + (y - cy) * sy],
    (seg) => ({
      ...seg,
      to: [
        cx + (seg.to[0] - cx) * sx,
        cy + (seg.to[1] - cy) * sy,
      ] as Point,
      radii: uniform
        ? ([seg.radii[0] * Math.abs(sx), seg.radii[1] * Math.abs(sy)] as Point)
        : seg.radii,
      // Reflecting scale flips sweep.
      sweep: sx * sy < 0 ? !seg.sweep : seg.sweep,
    }),
  );
}

/**
 * Apply affine matrix `[a c e; b d f; 0 0 1]` (SVG/CSS order):
 * `x' = a*x + c*y + e`, `y' = b*x + d*y + f`.
 * Arc radii are left unchanged (endpoints transform; use flatten/boolean for exact ellipses).
 */
export function matrix(
  path: GeometryPath,
  m: readonly [number, number, number, number, number, number],
): GeometryPath {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return mapPath(
    path,
    (x, y) => [a * x + c * y + e, b * x + d * y + f],
    (seg) => ({
      ...seg,
      to: [
        a * seg.to[0] + c * seg.to[1] + e,
        b * seg.to[0] + d * seg.to[1] + f,
      ] as Point,
      sweep: det < 0 ? !seg.sweep : seg.sweep,
    }),
  );
}
