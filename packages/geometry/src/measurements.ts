import type { GeometryBounds, GeometryPath, PathSegment, Point } from "./types.js";

const SAMPLE = 24;

function dist(a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return Math.hypot(dx, dy);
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

/** Approximate SVG elliptical arc as polyline samples (W3C endpoint-to-center). */
function sampleArc(
  from: Point,
  seg: Extract<PathSegment, { type: "arc" }>,
  samples: number,
): Point[] {
  const [x1, y1] = from;
  const [x2, y2] = seg.to;
  let rx = Math.abs(seg.radii[0]);
  let ry = Math.abs(seg.radii[1]);
  if (rx < 1e-12 || ry < 1e-12) {
    return [seg.to];
  }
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

  const pts: Point[] = [];
  for (let i = 1; i <= samples; i++) {
    const t = i / samples;
    const θ = θ1 + Δθ * t;
    const x = cosφ * rx * Math.cos(θ) - sinφ * ry * Math.sin(θ) + cx;
    const y = sinφ * rx * Math.cos(θ) + cosφ * ry * Math.sin(θ) + cy;
    pts.push([x, y]);
  }
  return pts;
}

/** Flatten path to polyline rings (each subpath starts after move). */
function flatten(path: GeometryPath): Point[][] {
  const rings: Point[][] = [];
  let current: Point[] = [];
  let start: Point | null = null;
  let cursor: Point | null = null;

  const push = (p: Point) => {
    current.push(p);
    cursor = p;
  };

  for (const seg of path.segments) {
    switch (seg.type) {
      case "move":
        if (current.length > 0) rings.push(current);
        current = [seg.to];
        start = seg.to;
        cursor = seg.to;
        break;
      case "line":
        if (cursor) push(seg.to);
        break;
      case "quadratic":
        if (cursor) {
          for (let i = 1; i <= SAMPLE; i++) {
            push(quadAt(cursor, seg.control, seg.to, i / SAMPLE));
          }
        }
        break;
      case "cubic":
        if (cursor) {
          for (let i = 1; i <= SAMPLE; i++) {
            push(cubicAt(cursor, seg.control1, seg.control2, seg.to, i / SAMPLE));
          }
        }
        break;
      case "arc":
        if (cursor) {
          for (const p of sampleArc(cursor, seg, SAMPLE)) push(p);
        }
        break;
      case "close":
        if (start && cursor && (cursor[0] !== start[0] || cursor[1] !== start[1])) {
          push(start);
        }
        if (current.length > 0) rings.push(current);
        current = [];
        start = null;
        cursor = null;
        break;
    }
  }
  if (current.length > 0) rings.push(current);
  return rings;
}

function emptyBounds(): GeometryBounds {
  return { x: 0, y: 0, width: 0, height: 0 };
}

/** Axis-aligned bounds from flattened samples. */
export function bounds(path: GeometryPath): GeometryBounds {
  const rings = flatten(path);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ring of rings) {
    for (const [x, y] of ring) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return emptyBounds();
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

/**
 * Signed area via shoelace on flattened rings.
 * Sign follows vertex winding (CCW positive in math y-up; SVG y-down inverts visual sense).
 */
export function area(path: GeometryPath): number {
  let total = 0;
  for (const ring of flatten(path)) {
    if (ring.length < 3) continue;
    let a = 0;
    for (let i = 0; i < ring.length; i++) {
      const [x1, y1] = ring[i]!;
      const [x2, y2] = ring[(i + 1) % ring.length]!;
      a += x1 * y2 - x2 * y1;
    }
    total += a / 2;
  }
  return total;
}

/** Approximate path length from flattened samples. */
export function length(path: GeometryPath): number {
  let total = 0;
  for (const ring of flatten(path)) {
    for (let i = 1; i < ring.length; i++) {
      total += dist(ring[i - 1]!, ring[i]!);
    }
  }
  return total;
}

/** Area-weighted centroid of flattened rings; falls back to mean of sample points. */
export function centroid(path: GeometryPath): Point {
  const rings = flatten(path);
  let areaSum = 0;
  let cx = 0;
  let cy = 0;
  let fallX = 0;
  let fallY = 0;
  let fallN = 0;

  for (const ring of rings) {
    for (const [x, y] of ring) {
      fallX += x;
      fallY += y;
      fallN++;
    }
    if (ring.length < 3) continue;
    let a2 = 0; // 2 * area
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
    const ringCx = rx / (3 * a2);
    const ringCy = ry / (3 * a2);
    cx += ringCx * ringArea;
    cy += ringCy * ringArea;
    areaSum += ringArea;
  }

  if (Math.abs(areaSum) > 1e-12) {
    return [cx / areaSum, cy / areaSum];
  }
  if (fallN === 0) return [0, 0];
  return [fallX / fallN, fallY / fallN];
}
