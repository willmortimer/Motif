import type { GeometryPath, Point } from "./types.js";

const TAU = Math.PI * 2;

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function polar(center: Point, radius: number, angleRad: number): Point {
  return [
    center[0] + radius * Math.cos(angleRad),
    center[1] + radius * Math.sin(angleRad),
  ];
}

/**
 * Full circle as two SVG arcs (sweep=1), closed.
 * Center is not an on-path point; use `bounds` / measurements for extents.
 */
export function circle(opts: {
  id: string;
  center: Point;
  radius: number;
}): GeometryPath {
  const { id, center, radius } = opts;
  const r = Math.abs(radius);
  const right: Point = [center[0] + r, center[1]];
  const left: Point = [center[0] - r, center[1]];
  return {
    id,
    fillRule: "nonzero",
    segments: [
      { type: "move", to: right },
      {
        type: "arc",
        radii: [r, r],
        rotation: 0,
        largeArc: false,
        sweep: true,
        to: left,
      },
      {
        type: "arc",
        radii: [r, r],
        rotation: 0,
        largeArc: false,
        sweep: true,
        to: right,
      },
      { type: "close" },
    ],
  };
}

/**
 * Annulus (ring) as a single compound path: outer circle + reverse inner circle
 * with `fillRule: "evenodd"` so the hole punches through.
 *
 * Alternative: keep two separate paths and `subtract` via a `GeometryBackend`.
 */
export function rings(opts: {
  id: string;
  center: Point;
  outerRadius: number;
  innerRadius: number;
}): GeometryPath {
  const { id, center, outerRadius, innerRadius } = opts;
  const ro = Math.abs(outerRadius);
  const ri = Math.abs(innerRadius);
  const outerRight: Point = [center[0] + ro, center[1]];
  const outerLeft: Point = [center[0] - ro, center[1]];
  const innerRight: Point = [center[0] + ri, center[1]];
  const innerLeft: Point = [center[0] - ri, center[1]];
  return {
    id,
    fillRule: "evenodd",
    segments: [
      // Outer (CCW / sweep true)
      { type: "move", to: outerRight },
      {
        type: "arc",
        radii: [ro, ro],
        rotation: 0,
        largeArc: false,
        sweep: true,
        to: outerLeft,
      },
      {
        type: "arc",
        radii: [ro, ro],
        rotation: 0,
        largeArc: false,
        sweep: true,
        to: outerRight,
      },
      { type: "close" },
      // Inner hole (opposite sweep so evenodd punches)
      { type: "move", to: innerRight },
      {
        type: "arc",
        radii: [ri, ri],
        rotation: 0,
        largeArc: false,
        sweep: false,
        to: innerLeft,
      },
      {
        type: "arc",
        radii: [ri, ri],
        rotation: 0,
        largeArc: false,
        sweep: false,
        to: innerRight,
      },
      { type: "close" },
    ],
  };
}

/** Axis-aligned rectangle with corners at (x,y) and (x+width, y+height). */
export function rect(opts: {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}): GeometryPath {
  const { id, x, y, width, height } = opts;
  return {
    id,
    fillRule: "nonzero",
    segments: [
      { type: "move", to: [x, y] },
      { type: "line", to: [x + width, y] },
      { type: "line", to: [x + width, y + height] },
      { type: "line", to: [x, y + height] },
      { type: "close" },
    ],
  };
}

/**
 * Regular polygon. Vertices start at angle 0 (east of center) and proceed CCW.
 * `sides` is clamped to at least 3.
 */
export function regularPolygon(opts: {
  id: string;
  center: Point;
  radius: number;
  sides: number;
}): GeometryPath {
  const { id, center, radius } = opts;
  const sides = Math.max(3, Math.floor(opts.sides));
  const r = Math.abs(radius);
  const verts: Point[] = [];
  for (let i = 0; i < sides; i++) {
    verts.push(polar(center, r, (TAU * i) / sides));
  }
  return {
    id,
    fillRule: "nonzero",
    segments: [
      { type: "move", to: verts[0]! },
      ...verts.slice(1).map((to) => ({ type: "line" as const, to })),
      { type: "close" },
    ],
  };
}

/**
 * Circular arc from `startAngle` to `endAngle` (degrees), centered at `center`.
 * Angles increase CCW from east. Uses a single SVG `A` (or two if the span is ≥180°).
 * Not closed unless `closed` is true (then a line back to center forms a sector pie).
 */
export function arc(opts: {
  id: string;
  center: Point;
  radius: number;
  startAngle: number;
  endAngle: number;
  /** When true, close as a sector (arc + lines through center). Default false. */
  closed?: boolean;
}): GeometryPath {
  const { id, center, closed = false } = opts;
  const r = Math.abs(opts.radius);
  let start = opts.startAngle;
  let end = opts.endAngle;
  // Normalize span into (-360, 360]
  let delta = end - start;
  while (delta > 360) delta -= 360;
  while (delta <= -360) delta += 360;
  end = start + delta;

  const startPt = polar(center, r, degToRad(start));
  const endPt = polar(center, r, degToRad(end));
  const sweep = delta >= 0;
  const absDelta = Math.abs(delta);

  const segments: GeometryPath["segments"] = [{ type: "move", to: startPt }];

  if (absDelta < 1e-9) {
    // Degenerate: point arc
    if (closed) {
      segments.push({ type: "line", to: center });
      segments.push({ type: "close" });
    }
    return { id, fillRule: "nonzero", segments };
  }

  if (absDelta <= 180) {
    segments.push({
      type: "arc",
      radii: [r, r],
      rotation: 0,
      largeArc: false,
      sweep,
      to: endPt,
    });
  } else {
    // Split into two ≤180 arcs so largeArc stays well-defined.
    const mid = start + delta / 2;
    const midPt = polar(center, r, degToRad(mid));
    segments.push({
      type: "arc",
      radii: [r, r],
      rotation: 0,
      largeArc: false,
      sweep,
      to: midPt,
    });
    segments.push({
      type: "arc",
      radii: [r, r],
      rotation: 0,
      largeArc: false,
      sweep,
      to: endPt,
    });
  }

  if (closed) {
    segments.push({ type: "line", to: center });
    segments.push({ type: "close" });
  }

  return { id, fillRule: "nonzero", segments };
}

/**
 * Star polygon alternating outer/inner radii.
 * `points` is the number of outer tips (clamped to ≥2).
 * First tip is at angle 0 (east).
 */
export function star(opts: {
  id: string;
  center: Point;
  outerRadius: number;
  innerRadius: number;
  points: number;
}): GeometryPath {
  const { id, center } = opts;
  const tips = Math.max(2, Math.floor(opts.points));
  const ro = Math.abs(opts.outerRadius);
  const ri = Math.abs(opts.innerRadius);
  const verts: Point[] = [];
  for (let i = 0; i < tips * 2; i++) {
    const radius = i % 2 === 0 ? ro : ri;
    verts.push(polar(center, radius, (TAU * i) / (tips * 2)));
  }
  return {
    id,
    fillRule: "nonzero",
    segments: [
      { type: "move", to: verts[0]! },
      ...verts.slice(1).map((to) => ({ type: "line" as const, to })),
      { type: "close" },
    ],
  };
}
