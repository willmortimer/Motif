import type { ArtboardOverlayAnchor } from "../artboard/ArtboardViewport.tsx";
import type { WorldRect } from "../artboard/types.ts";

/** Inspection geometry already expressed in root SVG user space. */
export interface InspectionGeometryOverlay {
  readonly anchors?: ReadonlyArray<readonly [number, number]>;
  readonly extrema?: ReadonlyArray<readonly [number, number]>;
  readonly inkBounds?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
}

/**
 * Map inspection anchors/extrema (user space) onto artboard overlays.
 * Coordinates are consumed as-is — no second overlay transform.
 */
export function overlaysFromInspectionGeometry(
  geometry: InspectionGeometryOverlay | undefined,
): ArtboardOverlayAnchor[] {
  if (!geometry) {
    return [];
  }
  const overlays: ArtboardOverlayAnchor[] = [];
  for (const [index, point] of (geometry.anchors ?? []).entries()) {
    overlays.push({
      id: `inspect-anchor-${index}`,
      worldX: point[0],
      worldY: point[1],
    });
  }
  for (const [index, point] of (geometry.extrema ?? []).entries()) {
    overlays.push({
      id: `inspect-extremum-${index}`,
      worldX: point[0],
      worldY: point[1],
    });
  }
  return overlays;
}

export function inkBoundsToWorldRect(
  inkBounds: InspectionGeometryOverlay["inkBounds"],
): WorldRect | undefined {
  if (!inkBounds) {
    return undefined;
  }
  return {
    minX: inkBounds.x,
    minY: inkBounds.y,
    width: inkBounds.width,
    height: inkBounds.height,
  };
}
