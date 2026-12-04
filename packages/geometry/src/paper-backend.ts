/// <reference path="./paper-jsdom.d.ts" />
import { createRequire } from "node:module";

import { pathToSvgD } from "./svg-path.js";
import type {
  GeometryBackend,
  GeometryBounds,
  GeometryPath,
  PathSegment,
  Point,
} from "./types.js";

type PaperScope = {
  PaperScope: new () => PaperScopeInstance;
};

type PaperScopeInstance = {
  setup: (size: unknown) => void;
  Size: new (w: number, h: number) => unknown;
  Path: new (options?: unknown) => PaperPath;
  CompoundPath: new (options?: unknown) => PaperItem;
  project: {
    clear: () => void;
    importSVG: (svg: string, options?: unknown) => PaperItem | null;
  };
};

type PaperItem = {
  className?: string;
  children?: PaperItem[];
  pathData?: string;
  fillRule?: string;
  bounds?: { x: number; y: number; width: number; height: number };
  area?: number;
  remove?: () => void;
  unite?: (other: PaperItem) => PaperItem;
  subtract?: (other: PaperItem) => PaperItem;
  intersect?: (other: PaperItem) => PaperItem;
};

type PaperPath = PaperItem;

let sharedScope: PaperScopeInstance | null = null;

const require = createRequire(import.meta.url);

function loadPaper(): PaperScope {
  return require("paper-jsdom") as PaperScope;
}

function getScope(): PaperScopeInstance {
  if (sharedScope) return sharedScope;
  const scope = new (loadPaper()).PaperScope();
  scope.setup(new scope.Size(1, 1));
  sharedScope = scope;
  return scope;
}

function isDegenerate(path: GeometryPath): boolean {
  if (path.segments.length === 0) return true;
  // Zero-size rect / collapsed geometry: all points coincide or no extent.
  const pts: Point[] = [];
  for (const seg of path.segments) {
    if ("to" in seg && seg.to) pts.push(seg.to);
    if (seg.type === "quadratic") pts.push(seg.control);
    if (seg.type === "cubic") {
      pts.push(seg.control1);
      pts.push(seg.control2);
    }
  }
  if (pts.length === 0) return true;
  const [x0, y0] = pts[0]!;
  return pts.every(([x, y]) => Math.abs(x - x0) < 1e-12 && Math.abs(y - y0) < 1e-12);
}

function unwrapPathItem(item: PaperItem): PaperItem | null {
  let node: PaperItem | null = item;
  // importSVG typically returns Group → Path; peel singleton wrappers.
  while (
    node &&
    node.pathData === undefined &&
    node.children &&
    node.children.length === 1
  ) {
    node = node.children[0] ?? null;
  }
  return node;
}

function geometryToPaper(scope: PaperScopeInstance, path: GeometryPath): PaperItem | null {
  if (isDegenerate(path)) return null;
  try {
    const d = pathToSvgD(path);
    if (!d.trim()) return null;
    const fillRule = path.fillRule === "evenodd" ? "evenodd" : "nonzero";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill-rule="${fillRule}"/></svg>`;
    const imported = scope.project.importSVG(svg, { insert: false });
    if (!imported) return null;
    return unwrapPathItem(imported);
  } catch {
    return null;
  }
}

function parseSvgD(d: string): PathSegment[] {
  const segments: PathSegment[] = [];
  const tokens = d.match(/[MmLlHhVvCcQqSsTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return segments;

  let i = 0;
  let cmd = "";
  let cx = 0;
  let cy = 0;
  let startX = 0;
  let startY = 0;

  const num = (): number => {
    const t = tokens[i++];
    return t === undefined ? 0 : Number(t);
  };
  const hasNum = (): boolean => {
    const t = tokens[i];
    return t !== undefined && !/^[MmLlHhVvCcQqSsTtAaZz]$/.test(t);
  };

  while (i < tokens.length) {
    const t = tokens[i]!;
    if (/^[MmLlHhVvCcQqSsTtAaZz]$/.test(t)) {
      cmd = t;
      i++;
    } else if (!cmd) {
      break;
    }

    switch (cmd) {
      case "M":
      case "m": {
        const rel = cmd === "m";
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        startX = cx;
        startY = cy;
        segments.push({ type: "move", to: [cx, cy] });
        cmd = rel ? "l" : "L";
        break;
      }
      case "L":
      case "l": {
        const rel = cmd === "l";
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        segments.push({ type: "line", to: [cx, cy] });
        break;
      }
      case "H":
      case "h": {
        const rel = cmd === "h";
        const x = num();
        cx = rel ? cx + x : x;
        segments.push({ type: "line", to: [cx, cy] });
        break;
      }
      case "V":
      case "v": {
        const rel = cmd === "v";
        const y = num();
        cy = rel ? cy + y : y;
        segments.push({ type: "line", to: [cx, cy] });
        break;
      }
      case "C":
      case "c": {
        const rel = cmd === "c";
        const x1 = num();
        const y1 = num();
        const x2 = num();
        const y2 = num();
        const x = num();
        const y = num();
        const c1: Point = rel ? [cx + x1, cy + y1] : [x1, y1];
        const c2: Point = rel ? [cx + x2, cy + y2] : [x2, y2];
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        segments.push({ type: "cubic", control1: c1, control2: c2, to: [cx, cy] });
        break;
      }
      case "Q":
      case "q": {
        const rel = cmd === "q";
        const x1 = num();
        const y1 = num();
        const x = num();
        const y = num();
        const control: Point = rel ? [cx + x1, cy + y1] : [x1, y1];
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        segments.push({ type: "quadratic", control, to: [cx, cy] });
        break;
      }
      case "A":
      case "a": {
        const rel = cmd === "a";
        const rx = num();
        const ry = num();
        const rotation = num();
        const largeArc = num() !== 0;
        const sweep = num() !== 0;
        const x = num();
        const y = num();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        segments.push({
          type: "arc",
          radii: [rx, ry],
          rotation,
          largeArc,
          sweep,
          to: [cx, cy],
        });
        break;
      }
      case "Z":
      case "z":
        segments.push({ type: "close" });
        cx = startX;
        cy = startY;
        break;
      default:
        // Unsupported command — skip one number if present to avoid infinite loop.
        if (hasNum()) num();
        else i++;
        break;
    }
  }
  return segments;
}

function paperToGeometry(
  item: PaperItem | null | undefined,
  baseId: string,
): GeometryPath[] {
  if (!item) return [];
  try {
    const results: GeometryPath[] = [];

    const collect = (node: PaperItem, id: string) => {
      if (node.children && node.children.length > 0 && node.className === "CompoundPath") {
        // Prefer exporting compound as separate child paths when possible.
        let i = 0;
        for (const child of node.children) {
          collect(child, `${id}#${i++}`);
        }
        return;
      }
      if (node.children && node.children.length > 0 && !node.pathData) {
        let i = 0;
        for (const child of node.children) {
          collect(child, `${id}#${i++}`);
        }
        return;
      }
      const d = node.pathData;
      if (!d || !d.trim()) return;
      // Skip zero-area crumbs from nearly coincident edges.
      if (typeof node.area === "number" && Math.abs(node.area) < 1e-12) return;
      results.push({
        id,
        fillRule: node.fillRule === "evenodd" ? "evenodd" : "nonzero",
        segments: parseSvgD(d),
      });
    };

    collect(item, baseId);
    return results;
  } catch {
    return [];
  }
}

function safeBoolean(
  op: "unite" | "subtract" | "intersect",
  a: GeometryPath,
  b: GeometryPath | GeometryPath[],
  resultId: string,
): GeometryPath[] {
  const scope = getScope();
  try {
    scope.project.clear();
    const pa = geometryToPaper(scope, a);
    if (!pa) return [];

    let result: PaperItem | null = pa;
    const others = Array.isArray(b) ? b : [b];
    for (const other of others) {
      const pb = geometryToPaper(scope, other);
      if (!pb) {
        if (op === "unite") continue;
        // subtract/intersect with empty → empty or original
        if (op === "subtract") continue;
        return [];
      }
      if (!result) return [];
      const apply = result[op];
      if (!apply) return [];
      const next: PaperItem = apply.call(result, pb);
      try {
        pb.remove?.();
      } catch {
        /* ignore */
      }
      if (!next) return [];
      result = next;
    }

    const out = paperToGeometry(result, resultId);
    try {
      result?.remove?.();
      pa.remove?.();
    } catch {
      /* ignore */
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Paper.js-backed boolean ops and bounds.
 * Degenerate / zero-area / empty inputs return `[]` (or empty bounds) and do not throw.
 * Nearly coincident edges are swallowed via try/catch around Paper boolean ops.
 */
export class PaperBackend implements GeometryBackend {
  readonly id = "paper";
  readonly version = "0.12.18";

  union(paths: GeometryPath[]): GeometryPath[] {
    if (paths.length === 0) return [];
    if (paths.length === 1) {
      return [{ ...paths[0]!, segments: [...paths[0]!.segments] }];
    }
    const [first, ...rest] = paths;
    return safeBoolean("unite", first!, rest, `${first!.id}+union`);
  }

  subtract(a: GeometryPath, b: GeometryPath): GeometryPath[] {
    return safeBoolean("subtract", a, b, `${a.id}-subtract`);
  }

  intersect(a: GeometryPath, b: GeometryPath): GeometryPath[] {
    return safeBoolean("intersect", a, b, `${a.id}-intersect`);
  }

  bounds(path: GeometryPath): GeometryBounds {
    if (isDegenerate(path)) return { x: 0, y: 0, width: 0, height: 0 };
    const scope = getScope();
    try {
      scope.project.clear();
      const item = geometryToPaper(scope, path);
      if (!item || !item.bounds) return { x: 0, y: 0, width: 0, height: 0 };
      const b = item.bounds;
      item.remove?.();
      return { x: b.x, y: b.y, width: b.width, height: b.height };
    } catch {
      return { x: 0, y: 0, width: 0, height: 0 };
    }
  }
}

/** Shared singleton backend instance. */
export const paperBackend = new PaperBackend();
