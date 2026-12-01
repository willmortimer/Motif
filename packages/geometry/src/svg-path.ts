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

/**
 * Parse an SVG path `d` string into portable `PathSegment[]`.
 * Supports absolute and relative M L H V C S Q T A Z, implicit repeated
 * command argument groups, and comma or whitespace separators.
 *
 * Implemented here (not in `@motif/svg-document`) to avoid a dependency cycle:
 * svg-document does not depend on geometry. Prefer importing from `@motif/geometry`.
 */
export function parseSvgPath(d: string): PathSegment[] {
  const tokens = tokenize(d);
  const segments: PathSegment[] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;
  let lastCmd = "";
  let lastCubicCtrl: Point | null = null;
  let lastQuadCtrl: Point | null = null;

  const peekNumber = (): boolean => {
    if (i >= tokens.length) return false;
    const t = tokens[i]!;
    return t !== "" && /^-?[0-9]*\.?[0-9]+([eE][+-]?[0-9]+)?$/.test(t);
  };

  const num = (): number => {
    if (!peekNumber()) {
      throw new Error(`svg path: expected number near index ${i}`);
    }
    return Number(tokens[i++]!);
  };

  const flag = (): boolean => {
    if (i >= tokens.length) throw new Error("svg path: expected arc flag");
    const t = tokens[i]!;
    if (t === "0" || t === "1") {
      i++;
      return t === "1";
    }
    // Some serializers glue flags; accept leading digit of a longer token.
    if (/^[01]/.test(t)) {
      const f = t[0] === "1";
      const rest = t.slice(1);
      if (rest.length > 0) tokens[i] = rest;
      else i++;
      return f;
    }
    throw new Error(`svg path: invalid arc flag "${t}"`);
  };

  while (i < tokens.length) {
    let cmd = tokens[i]!;
    if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(cmd)) {
      i++;
      lastCmd = cmd;
    } else if (peekNumber() && lastCmd) {
      // Implicit repetition: after M/m subsequent pairs are L/l.
      cmd =
        lastCmd === "M"
          ? "L"
          : lastCmd === "m"
            ? "l"
            : lastCmd;
    } else {
      throw new Error(`svg path: unexpected token "${cmd}"`);
    }

    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();

    const readXY = (): Point => {
      const x = num();
      const y = num();
      return rel ? [cx + x, cy + y] : [x, y];
    };

    switch (C) {
      case "M": {
        const to = readXY();
        segments.push({ type: "move", to });
        cx = to[0];
        cy = to[1];
        startX = cx;
        startY = cy;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        lastCmd = rel ? "m" : "M";
        // Further coordinate pairs are implicit LineTos.
        while (peekNumber()) {
          const lineTo = readXY();
          segments.push({ type: "line", to: lineTo });
          cx = lineTo[0];
          cy = lineTo[1];
          lastCmd = rel ? "l" : "L";
        }
        break;
      }
      case "L": {
        do {
          const to = readXY();
          segments.push({ type: "line", to });
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case "H": {
        do {
          const x = num();
          const to: Point = [rel ? cx + x : x, cy];
          segments.push({ type: "line", to });
          cx = to[0];
        } while (peekNumber());
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case "V": {
        do {
          const y = num();
          const to: Point = [cx, rel ? cy + y : y];
          segments.push({ type: "line", to });
          cy = to[1];
        } while (peekNumber());
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      case "C": {
        do {
          const c1 = readXY();
          const c2 = readXY();
          const to = readXY();
          segments.push({ type: "cubic", control1: c1, control2: c2, to });
          lastCubicCtrl = c2;
          lastQuadCtrl = null;
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        break;
      }
      case "S": {
        do {
          const c1: Point = lastCubicCtrl
            ? [2 * cx - lastCubicCtrl[0], 2 * cy - lastCubicCtrl[1]]
            : [cx, cy];
          const c2 = readXY();
          const to = readXY();
          segments.push({ type: "cubic", control1: c1, control2: c2, to });
          lastCubicCtrl = c2;
          lastQuadCtrl = null;
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        break;
      }
      case "Q": {
        do {
          const control = readXY();
          const to = readXY();
          segments.push({ type: "quadratic", control, to });
          lastQuadCtrl = control;
          lastCubicCtrl = null;
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        break;
      }
      case "T": {
        do {
          const control: Point = lastQuadCtrl
            ? [2 * cx - lastQuadCtrl[0], 2 * cy - lastQuadCtrl[1]]
            : [cx, cy];
          const to = readXY();
          segments.push({ type: "quadratic", control, to });
          lastQuadCtrl = control;
          lastCubicCtrl = null;
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        break;
      }
      case "A": {
        do {
          const rx = Math.abs(num());
          const ry = Math.abs(num());
          const rotation = num();
          const largeArc = flag();
          const sweep = flag();
          const to = readXY();
          segments.push({
            type: "arc",
            radii: [rx, ry],
            rotation,
            largeArc,
            sweep,
            to,
          });
          lastCubicCtrl = null;
          lastQuadCtrl = null;
          cx = to[0];
          cy = to[1];
        } while (peekNumber());
        break;
      }
      case "Z": {
        segments.push({ type: "close" });
        cx = startX;
        cy = startY;
        lastCubicCtrl = null;
        lastQuadCtrl = null;
        break;
      }
      default:
        throw new Error(`svg path: unsupported command "${cmd}"`);
    }
  }

  return segments;
}

/** Tokenize SVG path `d`: commands and numbers, splitting on commas/whitespace. */
function tokenize(d: string): string[] {
  const out: string[] = [];
  const re =
    /([MmLlHhVvCcSsQqTtAaZz])|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    if (m[1]) out.push(m[1]);
    else if (m[2]) out.push(m[2]);
  }
  return out;
}
