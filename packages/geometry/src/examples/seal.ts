/**
 * Example construction builder (not a Motif design module).
 * Callable in-process — no filesystem reads.
 *
 * Builds a seal-like mark: outer ring (circle minus inner circle), plus a
 * radially repeated sector cut-out pattern.
 */
import { buildConstruction } from "../construction.js";
import { PaperBackend } from "../paper-backend.js";
import { arc, circle } from "../primitives.js";
import { repeatRadial } from "../repeat.js";
import type { ConstructionNode, GeometryPath, Point } from "../types.js";

function requiredNumber(record: Record<string, number>, key: string): number {
  const value = record[key];
  if (typeof value !== "number") {
    throw new Error(`construction parameter ${key} must be a number`);
  }
  return value;
}

export type SealParams = {
  /** Outer radius of the seal ring. */
  outerRadius: number;
  /** Inner radius of the seal ring (hole). */
  innerRadius: number;
  /** Number of radial sector copies (including the original). */
  sectorCount: number;
  /** Sector angular width in degrees. */
  sectorAngle: number;
  /** Sector outer radius (typically ≤ outerRadius). */
  sectorRadius: number;
};

const DEFAULTS: SealParams = {
  outerRadius: 100,
  innerRadius: 70,
  sectorCount: 8,
  sectorAngle: 18,
  sectorRadius: 95,
};

/**
 * Build the seal geometry + construction graph from numeric parameters.
 */
export function buildSeal(
  id = "seal",
  parameters: Partial<SealParams> = {},
): ReturnType<typeof buildConstruction> {
  const params: SealParams = { ...DEFAULTS, ...parameters };
  const center: Point = [0, 0];
  const backend = new PaperBackend();

  return buildConstruction({
    id,
    parameters: {
      outerRadius: params.outerRadius,
      innerRadius: params.innerRadius,
      sectorCount: params.sectorCount,
      sectorAngle: params.sectorAngle,
      sectorRadius: params.sectorRadius,
    },
    build: (p) => {
      const outerRadius = requiredNumber(p, "outerRadius");
      const innerRadius = requiredNumber(p, "innerRadius");
      const sectorAngle = requiredNumber(p, "sectorAngle");
      const sectorRadius = requiredNumber(p, "sectorRadius");
      const sectorCount = requiredNumber(p, "sectorCount");
      const outer = circle({
        id: `${id}:outer`,
        center,
        radius: outerRadius,
      });
      const inner = circle({
        id: `${id}:inner`,
        center,
        radius: innerRadius,
      });

      // Inner cut via boolean subtract.
      const ringPaths = backend.subtract(outer, inner);
      const ring: GeometryPath = ringPaths[0]
        ? { ...ringPaths[0], id: `${id}:ring` }
        : // Fallback compound evenodd if boolean yields nothing
          {
            id: `${id}:ring`,
            fillRule: "evenodd",
            segments: [...outer.segments, ...inner.segments],
          };

      // Pie sector from -halfAngle..+halfAngle, then radial repeat.
      const half = sectorAngle / 2;
      const sector = arc({
        id: `${id}:sector`,
        center,
        radius: sectorRadius,
        startAngle: -half,
        endAngle: half,
        closed: true,
      });
      const sectors = repeatRadial({
        path: sector,
        center,
        count: Math.max(1, Math.floor(sectorCount)),
      });

      const paths: GeometryPath[] = [ring, ...sectors];

      const nodes: ConstructionNode[] = [
        {
          id: `${id}:node:outer`,
          kind: "circle",
          children: [],
          parameters: { radius: outerRadius },
        },
        {
          id: `${id}:node:inner`,
          kind: "circle",
          children: [],
          parameters: { radius: innerRadius },
        },
        {
          id: `${id}:node:ring`,
          kind: "subtract",
          children: [`${id}:node:outer`, `${id}:node:inner`],
          parameters: {},
        },
        {
          id: `${id}:node:sector`,
          kind: "arc-sector",
          children: [],
          parameters: {
            angle: sectorAngle,
            radius: sectorRadius,
          },
        },
        {
          id: `${id}:node:sectors`,
          kind: "repeatRadial",
          children: [`${id}:node:sector`],
          parameters: { count: sectorCount },
        },
        {
          id: `${id}:node:root`,
          kind: "group",
          children: [`${id}:node:ring`, `${id}:node:sectors`],
          parameters: {},
        },
      ];

      const relationships = [
        `${id}:node:outer->${id}:node:ring`,
        `${id}:node:inner->${id}:node:ring`,
        `${id}:node:sector->${id}:node:sectors`,
        `${id}:node:ring->${id}:node:root`,
        `${id}:node:sectors->${id}:node:root`,
      ];

      return { paths, nodes, relationships };
    },
  });
}
