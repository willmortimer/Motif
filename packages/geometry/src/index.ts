/**
 * @motif/geometry — portable path geometry, transforms, boolean backends,
 * measurements, and construction graphs.
 *
 * Public API never exposes Paper.js types. Paper is confined to `paper-backend.ts`.
 */

export type {
  Point,
  PathSegment,
  GeometryPath,
  GeometryBounds,
  GeometryDocument,
  ConstructionNode,
  ConstructionGraph,
  GeometryBackend,
} from "./types.js";

export {
  circle,
  rings,
  rect,
  regularPolygon,
  arc,
  star,
} from "./primitives.js";

export { translate, rotate, scale, matrix } from "./transforms.js";

export { repeatRadial, repeatGrid } from "./repeat.js";

export { area, length, centroid, bounds } from "./measurements.js";

export { pathToSvgD } from "./svg-path.js";

export {
  buildConstruction,
  type ConstructionBuildResult,
  type ConstructionInput,
} from "./construction.js";

export { PaperBackend, paperBackend } from "./paper-backend.js";

export { buildSeal, type SealParams } from "./examples/seal.js";
