import type { GeometryPath, PathSegment, Point } from "./types.js";

/**
 * Maximum chord-to-arc deviation (user units) when converting elliptical arcs
 * to cubic Béziers under affine transforms. Keeps transforms exact on control
 * points while approximating the elliptical sweep within this budget.
 */
export const ARC_TO_CUBIC_MAX_DEVIATION = 0.5;

function mapPoint([x, y]: Point, fn: (x: number, y: number) => Point): Point {
  return fn(x, y);
}

function mapLinearSegment(
  seg: Exclude<PathSegment, { type: "arc" }>,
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
    case "close":
      return { type: "close" };
  }
}

type ArcCenter = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  cosφ: number;
  sinφ: number;
  θ1: number;
  Δθ: number;
};

function arcCenterParams(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
): ArcCenter | null {
  const [x1, y1] = from;
  const [x2, y2] = seg.to;
  let rx = Math.abs(seg.radii[0]);
  let ry = Math.abs(seg.radii[1]);
  if (rx < 1e-12 || ry < 1e-12) return null;
  if (Math.abs(x1 - x2) < 1e-12 && Math.abs(y1 - y2) < 1e-12) return null;

  const phi = (seg.rotation * Math.PI) / 180;
  const cosφ = Math.cos(phi);
  const sinφ = Math.sin(phi);

  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cosφ * dx + sinφ * dy;
  const y1p = -sinφ * dx + cosφ * dy;

  let λ = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (λ > 1) {
    const s = Math.sqrt(λ);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const x1p2 = x1p * x1p;
  const y1p2 = y1p * y1p;
  const num = rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2;
  const den = rx2 * y1p2 + ry2 * x1p2;
  let cFactor = den === 0 ? 0 : Math.sqrt(Math.max(0, num / den));
  if (seg.largeArc === seg.sweep) cFactor = -cFactor;

  const cxp = (cFactor * (rx * y1p)) / ry;
  const cyp = (cFactor * (-ry * x1p)) / rx;

  const cx = cosφ * cxp - sinφ * cyp + (x1 + x2) / 2;
  const cy = sinφ * cxp + cosφ * cyp + (y1 + y2) / 2;

  const angle = (u: Point, v: Point): number => {
    const mag = Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]);
    if (mag === 0) return 0;
    const n = Math.min(1, Math.max(-1, (u[0] * v[0] + u[1] * v[1]) / mag));
    const sign = u[0] * v[1] - u[1] * v[0] < 0 ? -1 : 1;
    return sign * Math.acos(n);
  };

  const v1: Point = [(x1p - cxp) / rx, (y1p - cyp) / ry];
  const v2: Point = [(-x1p - cxp) / rx, (-y1p - cyp) / ry];
  const θ1 = angle([1, 0], v1);
  let Δθ = angle(v1, v2);
  if (!seg.sweep && Δθ > 0) Δθ -= Math.PI * 2;
  if (seg.sweep && Δθ < 0) Δθ += Math.PI * 2;

  return { cx, cy, rx, ry, cosφ, sinφ, θ1, Δθ };
}

function arcPoint(c: ArcCenter, θ: number): Point {
  const cosθ = Math.cos(θ);
  const sinθ = Math.sin(θ);
  return [
    c.cosφ * c.rx * cosθ - c.sinφ * c.ry * sinθ + c.cx,
    c.sinφ * c.rx * cosθ + c.cosφ * c.ry * sinθ + c.cy,
  ];
}

/**
 * Convert one elliptical arc into cubic Béziers within ARC_TO_CUBIC_MAX_DEVIATION.
 * Degenerate arcs become a single line (or nothing if endpoints coincide).
 */
function arcToCubics(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
  maxDeviation: number = ARC_TO_CUBIC_MAX_DEVIATION,
): PathSegment[] {
  const c = arcCenterParams(from, seg);
  if (!c) {
    if (Math.abs(from[0] - seg.to[0]) < 1e-12 && Math.abs(from[1] - seg.to[1]) < 1e-12) {
      return [];
    }
    return [{ type: "line", to: seg.to }];
  }

  const r = Math.max(c.rx, c.ry);
  // For unit circle, max cubic error over angle α ≈ 0.001α⁴ … use safe split:
  // α_max from r(1-cos(α/2)) ≲ maxDeviation for circular bound, then clamp to ≤90°.
  let maxAlpha = Math.PI / 2;
  if (r > 1e-12 && maxDeviation > 0) {
    const cosHalf = 1 - maxDeviation / r;
    if (cosHalf > -1 && cosHalf < 1) {
      maxAlpha = Math.min(Math.PI / 2, 2 * Math.acos(cosHalf));
    }
  }
  if (!Number.isFinite(maxAlpha) || maxAlpha < 1e-6) maxAlpha = 1e-6;

  const n = Math.max(1, Math.ceil(Math.abs(c.Δθ) / maxAlpha));
  const segments: PathSegment[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = c.θ1 + (c.Δθ * i) / n;
    const a1 = c.θ1 + (c.Δθ * (i + 1)) / n;
    const delta = a1 - a0;
    // Standard ellipse unit-circle cubic approx scaled by tangent factor.
    const t = (4 / 3) * Math.tan(delta / 4);
    const p0 = arcPoint(c, a0);
    const p3 = arcPoint(c, a1);
    // Unit-circle tangents in ellipse parameter space, mapped by rotation/radii.
    const cos0 = Math.cos(a0);
    const sin0 = Math.sin(a0);
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);
    // Derivative direction on ellipse: d/dθ = R * [-rx sinθ, ry cosθ]
    const d0x = -c.cosφ * c.rx * sin0 - c.sinφ * c.ry * cos0;
    const d0y = -c.sinφ * c.rx * sin0 + c.cosφ * c.ry * cos0;
    const d1x = -c.cosφ * c.rx * sin1 - c.sinφ * c.ry * cos1;
    const d1y = -c.sinφ * c.rx * sin1 + c.cosφ * c.ry * cos1;

    const c1: Point = [p0[0] + t * d0x, p0[1] + t * d0y];
    const c2: Point = [p3[0] - t * d1x, p3[1] - t * d1y];
    segments.push({ type: "cubic", control1: c1, control2: c2, to: p3 });
  }
  return segments;
}

/**
 * Apply an affine map to a path. Arcs are converted to cubics (see
 * ARC_TO_CUBIC_MAX_DEVIATION) so reflection and nonuniform scale update the
 * full geometry, not only endpoints. Repeated / degenerate points do not throw.
 */
function mapPathAffine(
  path: GeometryPath,
  fn: (x: number, y: number) => Point,
): GeometryPath {
  const out: PathSegment[] = [];
  let cursor: Point | null = null;

  for (const seg of path.segments) {
    if (seg.type === "arc") {
      const from = cursor ?? seg.to;
      const cubics = arcToCubics(from, seg);
      for (const c of cubics) {
        out.push(mapLinearSegment(c as Exclude<PathSegment, { type: "arc" }>, fn));
        if (c.type === "cubic" || c.type === "line") cursor = c.to;
      }
      // Keep cursor at transformed endpoint even if cubics empty (degenerate).
      cursor = mapPoint(seg.to, fn);
      continue;
    }

    const mapped = mapLinearSegment(seg, fn);
    out.push(mapped);
    if (seg.type === "move") cursor = seg.to;
    else if (seg.type === "line" || seg.type === "quadratic" || seg.type === "cubic") {
      cursor = seg.to;
    } else if (seg.type === "close") {
      cursor = null;
    }
  }

  return {
    id: path.id,
    fillRule: path.fillRule,
    segments: out,
  };
}

/** Translate by `(dx, dy)`. Returns a new path; input is not mutated. */
export function translate(
  path: GeometryPath,
  dx: number,
  dy: number,
): GeometryPath {
  return mapPathAffine(path, (x, y) => [x + dx, y + dy]);
}

/**
 * Rotate by `degrees` around `center` (default origin).
 * Returns a new path; input is not mutated. Arcs become cubics within
 * ARC_TO_CUBIC_MAX_DEVIATION so composition matches a combined affine map.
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
  return mapPathAffine(path, (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  });
}

/**
 * Scale by `(sx, sy)` around `center` (default origin).
 * Reflection (negative scale) and nonuniform scale convert arcs to cubics and
 * transform all control points. Area sign flips under reflection (det < 0).
 * Uniform scale multiplies polygon area by |sx*sy| = sx² (determinant).
 */
export function scale(
  path: GeometryPath,
  sx: number,
  sy: number = sx,
  center: Point = [0, 0],
): GeometryPath {
  const [cx, cy] = center;
  return mapPathAffine(path, (x, y) => [
    cx + (x - cx) * sx,
    cy + (y - cy) * sy,
  ]);
}

/**
 * Apply affine matrix `[a c e; b d f; 0 0 1]` (SVG/CSS order):
 * `x' = a*x + c*y + e`, `y' = b*x + d*y + f`.
 * Arcs are converted to cubics before mapping (ARC_TO_CUBIC_MAX_DEVIATION).
 */
export function matrix(
  path: GeometryPath,
  m: readonly [number, number, number, number, number, number],
): GeometryPath {
  const [a, b, c, d, e, f] = m;
  return mapPathAffine(path, (x, y) => [a * x + c * y + e, b * x + d * y + f]);
}
