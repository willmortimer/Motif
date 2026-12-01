/** Cartesian point as `[x, y]`. */
export type Point = readonly [number, number];

/**
 * Portable path segment. Discriminated by `type`.
 * No Paper.js objects — serialize via `pathToSvgD` for SVG.
 */
export type PathSegment =
  | { type: "move"; to: Point }
  | { type: "line"; to: Point }
  | { type: "quadratic"; control: Point; to: Point }
  | { type: "cubic"; control1: Point; control2: Point; to: Point }
  | {
      type: "arc";
      /** Ellipse radii `[rx, ry]`. */
      radii: Point;
      /** X-axis rotation in degrees. */
      rotation: number;
      largeArc: boolean;
      /** `true` = positive-angle (CCW in SVG user space with y-down). */
      sweep: boolean;
      to: Point;
    }
  | { type: "close" };

export type GeometryPath = {
  id: string;
  segments: PathSegment[];
  fillRule: "nonzero" | "evenodd";
};

export type GeometryBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type GeometryDocument = {
  schemaVersion: 1;
  id: string;
  paths: GeometryPath[];
  bounds: GeometryBounds;
};

export type ConstructionNode = {
  id: string;
  kind: string;
  children: string[];
  parameters: Record<string, number | string | boolean>;
};

export type ConstructionGraph = {
  schemaVersion: 1;
  nodes: ConstructionNode[];
  relationships: string[];
};

/**
 * Pluggable boolean / bounds engine. Implementations must not leak engine types.
 */
export type GeometryBackend = {
  id: string;
  version: string;
  union(paths: GeometryPath[]): GeometryPath[];
  subtract(a: GeometryPath, b: GeometryPath): GeometryPath[];
  intersect(a: GeometryPath, b: GeometryPath): GeometryPath[];
  bounds(path: GeometryPath): GeometryBounds;
};
