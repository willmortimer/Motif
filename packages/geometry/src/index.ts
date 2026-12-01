/**
 * @motif/geometry — portable path geometry, transforms, boolean backends,
 * measurements, and construction graphs.
 *
 * Public API never exposes Paper.js types. Paper is confined to `paper-backend.ts`.
 *
 * SVG path `d` parsing (`parseSvgPath`) lives here — not in `@motif/svg-document` —
 * because svg-document does not depend on geometry and we avoid a dependency cycle.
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

export {
  translate,
  rotate,
  scale,
  matrix,
  ARC_TO_CUBIC_MAX_DEVIATION,
} from "./transforms.js";

export { repeatRadial, repeatGrid } from "./repeat.js";

export {
  area,
  length,
  centroid,
  bounds,
  measurePath,
  type MeasuredValue,
  type MeasureOptions,
} from "./measurements.js";

export { pathToSvgD, parseSvgPath } from "./svg-path.js";

export {
  buildConstruction,
  type ConstructionBuildResult,
  type ConstructionInput,
} from "./construction.js";

export { PaperBackend, paperBackend } from "./paper-backend.js";

export { buildSeal, type SealParams } from "./examples/seal.js";
