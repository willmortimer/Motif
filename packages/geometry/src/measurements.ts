import type { GeometryBounds, GeometryPath, PathSegment, Point } from "./types.js";

/**
 * Measurement record stating how a numeric result was obtained.
 * Never use `certainty: "exact"` for fixed-sample approximations.
 */
export interface MeasuredValue {
  name: string;
  value: number | null;
  unit: "user";
  method:
    | "analytic"
    | "derivative-roots"
    | "adaptive-integral"
    | "shoelace"
    | "fill-rule"
    | "sampled";
  tolerance: number | null;
  certainty: "exact" | "tolerance" | "unavailable";
}

export type MeasureOptions = {
  /** Chord-to-curve error budget for adaptive length/area (user units). Default 1e-4. */
  tolerance?: number;
};

const DEFAULT_TOLERANCE = 1e-4;

function dist(a: Point, b: Point): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function quadAt(p0: Point, p1: Point, p2: Point, t: number): Point {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  return lerp(a, b, t);
}

function cubicAt(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const a = lerp(p0, p1, t);
  const b = lerp(p1, p2, t);
  const c = lerp(p2, p3, t);
  return lerp(lerp(a, b, t), lerp(b, c, t), t);
}

function expandBounds(
  b: { minX: number; minY: number; maxX: number; maxY: number },
  p: Point,
): void {
  if (p[0] < b.minX) b.minX = p[0];
  if (p[1] < b.minY) b.minY = p[1];
  if (p[0] > b.maxX) b.maxX = p[0];
  if (p[1] > b.maxY) b.maxY = p[1];
}

function emptyBounds(): GeometryBounds {
  return { x: 0, y: 0, width: 0, height: 0 };
}

function finishBounds(b: {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}): GeometryBounds {
  if (!Number.isFinite(b.minX)) return emptyBounds();
  return {
    x: b.minX,
    y: b.minY,
    width: b.maxX - b.minX,
    height: b.maxY - b.minY,
  };
}

/** Quadratic roots of at² + bt + c = 0 in (0, 1). */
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
  const pts: Point[] = [p0, p2];
  for (let axis = 0; axis < 2; axis++) {
    const a = p0[axis]! - 2 * p1[axis]! + p2[axis]!;
    const b = p1[axis]! - p0[axis]!;
    // B'(t) = 2(a t + b) = 0 → t = -b/a
    if (Math.abs(a) > 1e-14) {
      const t = -b / a;
      if (t > 0 && t < 1) pts.push(quadAt(p0, p1, p2, t));
    }
  }
  return pts;
}

function cubicExtrema(p0: Point, p1: Point, p2: Point, p3: Point): Point[] {
  const pts: Point[] = [p0, p3];
  for (let axis = 0; axis < 2; axis++) {
    const a0 = p0[axis]!;
    const a1 = p1[axis]!;
    const a2 = p2[axis]!;
    const a3 = p3[axis]!;
    // B'(t) = 3(A t² + B t + C) where
    // A = -a0 + 3a1 - 3a2 + a3
    // B = 2a0 - 4a1 + 2a2
    // C = -a0 + a1
    const A = -a0 + 3 * a1 - 3 * a2 + a3;
    const B = 2 * a0 - 4 * a1 + 2 * a2;
    const C = -a0 + a1;
    for (const t of quadRoots(A, B, C)) {
      pts.push(cubicAt(p0, p1, p2, p3, t));
    }
  }
  return pts;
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

/** W3C SVG endpoint-to-center parameterization. Returns null for degenerate radii. */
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

function angleInSweep(θ: number, θ1: number, Δθ: number): boolean {
  const eps = 1e-10;
  if (Math.abs(Δθ) < eps) return false;
  let t = (θ - θ1) / Δθ;
  // Normalize candidate angles that may differ by 2π from principal value.
  if (t < -eps || t > 1 + eps) {
    const alt = θ + (Δθ > 0 ? -2 * Math.PI : 2 * Math.PI);
    t = (alt - θ1) / Δθ;
  }
  return t >= -eps && t <= 1 + eps;
}

/** Analytic elliptical-arc extrema (endpoints + axis-aligned critical angles in sweep). */
function arcExtrema(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
): { points: Point[]; analytic: boolean } {
  const c = arcCenterParams(from, seg);
  if (!c) return { points: [from, seg.to], analytic: true };

  const pts: Point[] = [from, seg.to];
  // dx/dθ = 0 → tan θ = -(ry sinφ) / (rx cosφ)
  // dy/dθ = 0 → tan θ =  (ry cosφ) / (rx sinφ)
  const candidates: number[] = [];
  const addPair = (θ: number) => {
    candidates.push(θ, θ + Math.PI);
  };
  addPair(Math.atan2(-c.ry * c.sinφ, c.rx * c.cosφ));
  addPair(Math.atan2(c.ry * c.cosφ, c.rx * c.sinφ));

  for (let raw of candidates) {
    // Bring near θ1 for sweep membership checks.
    while (raw < c.θ1 - 2 * Math.PI) raw += 2 * Math.PI;
    while (raw > c.θ1 + 2 * Math.PI) raw -= 2 * Math.PI;
    for (const θ of [raw, raw + 2 * Math.PI, raw - 2 * Math.PI]) {
      if (angleInSweep(θ, c.θ1, c.Δθ)) {
        pts.push(arcPoint(c, θ));
      }
    }
  }
  return { points: pts, analytic: true };
}

function sampleArcAdaptive(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
  tolerance: number,
): Point[] {
  const c = arcCenterParams(from, seg);
  if (!c) return [seg.to];
  const pts: Point[] = [];
  const maxStep = Math.PI / 2;
  const errBudget = Math.max(tolerance, 1e-9);
  // Chord error for circular arc ≈ r (1 - cos(Δ/2)); use max(rx,ry).
  const r = Math.max(c.rx, c.ry);
  let step =
    r < 1e-12
      ? maxStep
      : Math.min(maxStep, 2 * Math.acos(Math.max(-1, Math.min(1, 1 - errBudget / r))));
  if (!Number.isFinite(step) || step < 1e-6) step = 1e-6;

  const n = Math.max(1, Math.ceil(Math.abs(c.Δθ) / step));
  for (let i = 1; i <= n; i++) {
    pts.push(arcPoint(c, c.θ1 + (c.Δθ * i) / n));
  }
  return pts;
}

/** Adaptive cubic length via recursive subdivision (chord-to-curve mid error). */
function adaptiveCubicLength(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  tolerance: number,
  depth = 0,
): number {
  const mid = cubicAt(p0, p1, p2, p3, 0.5);
  const chordMid = lerp(p0, p3, 0.5);
  const err = dist(mid, chordMid);
  if (err <= tolerance || depth > 20) {
    return dist(p0, p3);
  }
  // de Casteljau split
  const p01 = lerp(p0, p1, 0.5);
  const p12 = lerp(p1, p2, 0.5);
  const p23 = lerp(p2, p3, 0.5);
  const p012 = lerp(p01, p12, 0.5);
  const p123 = lerp(p12, p23, 0.5);
  const p0123 = lerp(p012, p123, 0.5);
  const halfTol = tolerance * 0.5;
  return (
    adaptiveCubicLength(p0, p01, p012, p0123, halfTol, depth + 1) +
    adaptiveCubicLength(p0123, p123, p23, p3, halfTol, depth + 1)
  );
}

function adaptiveQuadLength(
  p0: Point,
  p1: Point,
  p2: Point,
  tolerance: number,
  depth = 0,
): number {
  const mid = quadAt(p0, p1, p2, 0.5);
  const chordMid = lerp(p0, p2, 0.5);
  const err = dist(mid, chordMid);
  if (err <= tolerance || depth > 20) {
    return dist(p0, p2);
  }
  const p01 = lerp(p0, p1, 0.5);
  const p12 = lerp(p1, p2, 0.5);
  const p012 = lerp(p01, p12, 0.5);
  const halfTol = tolerance * 0.5;
  return (
    adaptiveQuadLength(p0, p01, p012, halfTol, depth + 1) +
    adaptiveQuadLength(p012, p12, p2, halfTol, depth + 1)
  );
}

/** Green's theorem sample: accumulate ∫ x dy along polyline. */
function shoelaceRing(ring: Point[]): number {
  if (ring.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function adaptiveCubicArea(
  p0: Point,
  p1: Point,
  p2: Point,
  p3: Point,
  tolerance: number,
  depth = 0,
): number {
  // Trapezoid from chord vs mid-curve; subdivide until flat.
  const mid = cubicAt(p0, p1, p2, p3, 0.5);
  const chordMid = lerp(p0, p3, 0.5);
  const err = dist(mid, chordMid);
  if (err <= tolerance || depth > 20) {
    // signed area of triangle fan along chord
    return (p0[0] * p3[1] - p3[0] * p0[1]) / 2;
  }
  const p01 = lerp(p0, p1, 0.5);
  const p12 = lerp(p1, p2, 0.5);
  const p23 = lerp(p2, p3, 0.5);
  const p012 = lerp(p01, p12, 0.5);
  const p123 = lerp(p12, p23, 0.5);
  const p0123 = lerp(p012, p123, 0.5);
  const halfTol = tolerance * 0.5;
  return (
    adaptiveCubicArea(p0, p01, p012, p0123, halfTol, depth + 1) +
    adaptiveCubicArea(p0123, p123, p23, p3, halfTol, depth + 1)
  );
}

function adaptiveQuadArea(
  p0: Point,
  p1: Point,
  p2: Point,
  tolerance: number,
  depth = 0,
): number {
  const mid = quadAt(p0, p1, p2, 0.5);
  const chordMid = lerp(p0, p2, 0.5);
  const err = dist(mid, chordMid);
  if (err <= tolerance || depth > 20) {
    return (p0[0] * p2[1] - p2[0] * p0[1]) / 2;
  }
  const p01 = lerp(p0, p1, 0.5);
  const p12 = lerp(p1, p2, 0.5);
  const p012 = lerp(p01, p12, 0.5);
  const halfTol = tolerance * 0.5;
  return (
    adaptiveQuadArea(p0, p01, p012, halfTol, depth + 1) +
    adaptiveQuadArea(p012, p12, p2, halfTol, depth + 1)
  );
}

function adaptiveArcArea(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
  tolerance: number,
): number {
  const samples = sampleArcAdaptive(from, seg, tolerance);
  let a = 0;
  let prev = from;
  for (const p of samples) {
    a += (prev[0] * p[1] - p[0] * prev[1]) / 2;
    prev = p;
  }
  return a;
}

type ContourInfo = {
  points: Point[];
  signedArea: number;
  /** True when path used only line segments (analytic shoelace). */
  polygonal: boolean;
};

/**
 * Walk the path once, collecting closed contours (adaptive samples for curves)
 * and signed areas. Open trails are closed implicitly for area when ≥3 points.
 */
function collectContours(path: GeometryPath, tolerance: number): ContourInfo[] {
  const contours: ContourInfo[] = [];
  let ring: Point[] = [];
  let start: Point | null = null;
  let cursor: Point | null = null;
  let polygonal = true;
  let signed = 0;

  const flush = () => {
    if (ring.length >= 1 && start) {
      if (
        ring.length >= 2 &&
        (ring[ring.length - 1]![0] !== start[0] ||
          ring[ring.length - 1]![1] !== start[1])
      ) {
        // close geometrically for area
        signed += (ring[ring.length - 1]![0] * start[1] - start[0] * ring[ring.length - 1]![1]) / 2;
        ring.push(start);
      }
      if (ring.length >= 3) {
        contours.push({
          points: ring,
          signedArea: polygonal ? shoelaceRing(ring) : signed,
          polygonal,
        });
      }
    }
    ring = [];
    start = null;
    cursor = null;
    polygonal = true;
    signed = 0;
  };

  for (const seg of path.segments) {
    switch (seg.type) {
      case "move":
        flush();
        ring = [seg.to];
        start = seg.to;
        cursor = seg.to;
        polygonal = true;
        signed = 0;
        break;
      case "line":
        if (cursor) {
          signed += (cursor[0] * seg.to[1] - seg.to[0] * cursor[1]) / 2;
          ring.push(seg.to);
          cursor = seg.to;
        }
        break;
      case "quadratic":
        if (cursor) {
          polygonal = false;
          signed += adaptiveQuadArea(cursor, seg.control, seg.to, tolerance);
          // sample for nesting / centroid fallback
          const n = Math.max(4, Math.ceil(1 / Math.max(tolerance, 1e-6)));
          for (let i = 1; i <= Math.min(n, 64); i++) {
            ring.push(quadAt(cursor, seg.control, seg.to, i / Math.min(n, 64)));
          }
          cursor = seg.to;
        }
        break;
      case "cubic":
        if (cursor) {
          polygonal = false;
          signed += adaptiveCubicArea(
            cursor,
            seg.control1,
            seg.control2,
            seg.to,
            tolerance,
          );
          const n = Math.max(4, Math.ceil(1 / Math.max(tolerance, 1e-6)));
          for (let i = 1; i <= Math.min(n, 64); i++) {
            ring.push(
              cubicAt(cursor, seg.control1, seg.control2, seg.to, i / Math.min(n, 64)),
            );
          }
          cursor = seg.to;
        }
        break;
      case "arc":
        if (cursor) {
          polygonal = false;
          signed += adaptiveArcArea(cursor, seg, tolerance);
          for (const p of sampleArcAdaptive(cursor, seg, tolerance)) {
            ring.push(p);
          }
          cursor = seg.to;
        }
        break;
      case "close":
        flush();
        break;
    }
  }
  // trailing open subpath
  flush();
  return contours;
}

function pointInRing(p: Point, ring: Point[]): boolean {
  // Ray cast evenodd
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];
    const intersect =
      yi > p[1] !== yj > p[1] &&
      p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 0) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ringCentroid(ring: Point[]): Point {
  let x = 0;
  let y = 0;
  const n = ring.length;
  if (n === 0) return [0, 0];
  for (const [px, py] of ring) {
    x += px;
    y += py;
  }
  return [x / n, y / n];
}

/**
 * Filled area honoring fillRule.
 * - nonzero: |Σ signed contour areas| (outer + reverse holes cancel correctly).
 * - evenodd: nesting by containment; odd-depth contours contribute |area|.
 * Tolerance documents the adaptive integral used for curved contours.
 */
function filledAreaValue(
  path: GeometryPath,
  contours: ContourInfo[],
  tolerance: number,
): MeasuredValue {
  if (contours.length === 0) {
    return {
      name: "filledArea",
      value: 0,
      unit: "user",
      method: "fill-rule",
      tolerance,
      certainty: "tolerance",
    };
  }

  let value: number;
  if (path.fillRule === "nonzero") {
    let sum = 0;
    for (const c of contours) sum += c.signedArea;
    value = Math.abs(sum);
  } else {
    // evenodd: nesting depth via centroid-in-larger-contour (avoids tied centroids).
    // depth 0 → filled, depth 1 → hole, depth 2 → filled island, …
    const n = contours.length;
    const absA = contours.map((c) => Math.abs(c.signedArea));
    const depths = contours.map(() => 0);
    for (let i = 0; i < n; i++) {
      const ci = ringCentroid(contours[i]!.points);
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        if (absA[j]! <= absA[i]! + 1e-12) continue;
        if (pointInRing(ci, contours[j]!.points)) depths[i]!++;
      }
    }
    value = 0;
    for (let i = 0; i < n; i++) {
      const contrib = Math.abs(contours[i]!.signedArea);
      if (depths[i]! % 2 === 0) value += contrib;
      else value -= contrib;
    }
    value = Math.abs(value);
  }

  const allPoly = contours.every((c) => c.polygonal);
  return {
    name: "filledArea",
    value,
    unit: "user",
    method: "fill-rule",
    tolerance: allPoly ? null : tolerance,
    certainty: allPoly ? "exact" : "tolerance",
  };
}

/**
 * Axis-aligned bounds: analytic for lines; derivative-roots for quads/cubics;
 * analytic elliptical extrema for arcs.
 */
export function bounds(path: GeometryPath): GeometryBounds {
  const b = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  let cursor: Point | null = null;
  let start: Point | null = null;

  for (const seg of path.segments) {
    switch (seg.type) {
      case "move":
        expandBounds(b, seg.to);
        cursor = seg.to;
        start = seg.to;
        break;
      case "line":
        if (cursor) {
          expandBounds(b, seg.to);
          cursor = seg.to;
        }
        break;
      case "quadratic":
        if (cursor) {
          for (const p of quadraticExtrema(cursor, seg.control, seg.to)) {
            expandBounds(b, p);
          }
          cursor = seg.to;
        }
        break;
      case "cubic":
        if (cursor) {
          for (const p of cubicExtrema(cursor, seg.control1, seg.control2, seg.to)) {
            expandBounds(b, p);
          }
          cursor = seg.to;
        }
        break;
      case "arc":
        if (cursor) {
          for (const p of arcExtrema(cursor, seg).points) expandBounds(b, p);
          cursor = seg.to;
        }
        break;
      case "close":
        if (start && cursor) {
          // line back to start already covered by endpoints
          cursor = start;
        }
        break;
    }
  }
  return finishBounds(b);
}

/**
 * Signed contour area (sum of contour signed areas).
 * Polygons use shoelace (exact); curves use adaptive integral (tolerance 1e-4).
 * Does not apply fill-rule hole subtraction — see `measurePath` `filledArea`.
 */
export function area(path: GeometryPath, tolerance = DEFAULT_TOLERANCE): number {
  const contours = collectContours(path, tolerance);
  let total = 0;
  for (const c of contours) total += c.signedArea;
  return total;
}

/** Path length via adaptive subdivision (default tolerance 1e-4 user units). */
export function length(path: GeometryPath, tolerance = DEFAULT_TOLERANCE): number {
  let total = 0;
  let cursor: Point | null = null;
  let start: Point | null = null;

  for (const seg of path.segments) {
    switch (seg.type) {
      case "move":
        cursor = seg.to;
        start = seg.to;
        break;
      case "line":
        if (cursor) {
          total += dist(cursor, seg.to);
          cursor = seg.to;
        }
        break;
      case "quadratic":
        if (cursor) {
          total += adaptiveQuadLength(cursor, seg.control, seg.to, tolerance);
          cursor = seg.to;
        }
        break;
      case "cubic":
        if (cursor) {
          total += adaptiveCubicLength(
            cursor,
            seg.control1,
            seg.control2,
            seg.to,
            tolerance,
          );
          cursor = seg.to;
        }
        break;
      case "arc":
        if (cursor) {
          const samples = sampleArcAdaptive(cursor, seg, tolerance);
          let prev = cursor;
          for (const p of samples) {
            total += dist(prev, p);
            prev = p;
          }
          cursor = seg.to;
        }
        break;
      case "close":
        if (start && cursor) {
          total += dist(cursor, start);
          cursor = start;
        }
        break;
    }
  }
  return total;
}

/** Area-weighted centroid of contours; falls back to mean of contour points. */
export function centroid(path: GeometryPath, tolerance = DEFAULT_TOLERANCE): Point {
  const contours = collectContours(path, tolerance);
  let areaSum = 0;
  let cx = 0;
  let cy = 0;
  let fallX = 0;
  let fallY = 0;
  let fallN = 0;

  for (const c of contours) {
    for (const [x, y] of c.points) {
      fallX += x;
      fallY += y;
      fallN++;
    }
    const ring = c.points;
    if (ring.length < 3) continue;
    let a2 = 0;
    let rx = 0;
    let ry = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i]!;
      const [x2, y2] = ring[(i + 1) % ring.length]!;
      const cross = x1 * y2 - x2 * y1;
      a2 += cross;
      rx += (x1 + x2) * cross;
      ry += (y1 + y2) * cross;
    }
    if (Math.abs(a2) < 1e-12) continue;
    const ringArea = a2 / 2;
    cx += (rx / (3 * a2)) * ringArea;
    cy += (ry / (3 * a2)) * ringArea;
    areaSum += ringArea;
  }

  if (Math.abs(areaSum) > 1e-12) return [cx / areaSum, cy / areaSum];
  if (fallN === 0) return [0, 0];
  return [fallX / fallN, fallY / fallN];
}

function pathHasCurves(path: GeometryPath): boolean {
  return path.segments.some(
    (s) => s.type === "quadratic" || s.type === "cubic" || s.type === "arc",
  );
}

function pathIsPolygonal(path: GeometryPath): boolean {
  return path.segments.every(
    (s) => s.type === "move" || s.type === "line" || s.type === "close",
  );
}

/**
 * Structured measurements with method / unit / tolerance / certainty.
 *
 * - `boundsX/Y/width/height`: analytic or derivative-roots (exact when algebraic).
 * - `length`: adaptive-integral, certainty tolerance.
 * - `signedArea`: shoelace (exact) for polygons; adaptive-integral for curves.
 * - `filledArea`: fill-rule; not the outer shoelace alone when holes exist.
 */
export function measurePath(
  path: GeometryPath,
  options?: MeasureOptions,
): MeasuredValue[] {
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE;
  const b = bounds(path);
  const hasCurves = pathHasCurves(path);
  const polygonal = pathIsPolygonal(path);

  const boundsMethod = hasCurves
    ? path.segments.some((s) => s.type === "quadratic" || s.type === "cubic")
      ? ("derivative-roots" as const)
      : ("analytic" as const)
    : ("analytic" as const);

  // Arc-only paths still use analytic extrema.
  const boundsCertainty: MeasuredValue["certainty"] = "exact";

  const contours = collectContours(path, tolerance);
  let signed = 0;
  for (const c of contours) signed += c.signedArea;

  const signedArea: MeasuredValue = polygonal
    ? {
        name: "signedArea",
        value: signed,
        unit: "user",
        method: "shoelace",
        tolerance: null,
        certainty: "exact",
      }
    : {
        name: "signedArea",
        value: signed,
        unit: "user",
        method: "adaptive-integral",
        tolerance,
        certainty: "tolerance",
      };

  const len = length(path, tolerance);

  return [
    {
      name: "boundsX",
      value: b.x,
      unit: "user",
      method: boundsMethod,
      tolerance: null,
      certainty: boundsCertainty,
    },
    {
      name: "boundsY",
      value: b.y,
      unit: "user",
      method: boundsMethod,
      tolerance: null,
      certainty: boundsCertainty,
    },
    {
      name: "boundsWidth",
      value: b.width,
      unit: "user",
      method: boundsMethod,
      tolerance: null,
      certainty: boundsCertainty,
    },
    {
      name: "boundsHeight",
      value: b.height,
      unit: "user",
      method: boundsMethod,
      tolerance: null,
      certainty: boundsCertainty,
    },
    {
      name: "length",
      value: len,
      unit: "user",
      method: "adaptive-integral",
      tolerance,
      certainty: "tolerance",
    },
    signedArea,
    filledAreaValue(path, contours, tolerance),
  ];
}
