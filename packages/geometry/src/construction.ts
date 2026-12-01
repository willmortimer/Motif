import { bounds as measureBounds } from "./measurements.js";
import type {
  ConstructionGraph,
  ConstructionNode,
  GeometryDocument,
  GeometryPath,
} from "./types.js";

export type ConstructionBuildResult = {
  paths: GeometryPath[];
  nodes: ConstructionNode[];
  relationships: string[];
};

export type ConstructionInput = {
  id: string;
  parameters: Record<string, number>;
  build: (params: Record<string, number>) => ConstructionBuildResult;
};

/**
 * Run a parameterized construction builder and package the result as a
 * `GeometryDocument` + `ConstructionGraph`. Bounds are the union of path bounds.
 */
export function buildConstruction(input: ConstructionInput): {
  document: GeometryDocument;
  graph: ConstructionGraph;
} {
  const built = input.build(input.parameters);
  const paths = built.paths;
  const nodes = built.nodes;
  const relationships = built.relationships;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const path of paths) {
    const b = measureBounds(path);
    if (b.width === 0 && b.height === 0 && paths.length > 0) {
      // still include origin of empty
    }
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }

  const document: GeometryDocument = {
    schemaVersion: 1,
    id: input.id,
    paths,
    bounds: {
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
    },
  };

  const graph: ConstructionGraph = {
    schemaVersion: 1,
    nodes,
    relationships,
  };

  return { document, graph };
}
