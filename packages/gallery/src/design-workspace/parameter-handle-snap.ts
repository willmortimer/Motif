import { worldToScreen } from "../artboard/transform.ts";
import type {
  ViewBox,
  ViewportTransform,
  WorldRect,
} from "../artboard/types.ts";
import type { GalleryConstructionNodeBounds } from "../types.ts";

export const PARAMETER_HANDLE_SNAP_THRESHOLD_PX = 6;

export interface SnapRadiusValueInput {
  readonly pointerScreenX: number;
  readonly pointerScreenY: number;
  readonly centerX: number;
  readonly centerY: number;
  readonly rawRadius: number;
  readonly bounds: GalleryConstructionNodeBounds;
  readonly guidesH: readonly number[];
  readonly guidesV: readonly number[];
  readonly transform: ViewportTransform;
  readonly viewBox: ViewBox;
}

function pushSnapCandidate(
  candidates: { radius: number; distancePx: number }[],
  radius: number,
  distancePx: number,
): void {
  if (distancePx <= PARAMETER_HANDLE_SNAP_THRESHOLD_PX) {
    candidates.push({ radius, distancePx });
  }
}

function boundsAsWorldRect(bounds: GalleryConstructionNodeBounds): WorldRect {
  return {
    minX: bounds.x,
    minY: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
}

/**
 * Snap a radius scalar when the pointer is near a guide or selected-node edge.
 */
export function snapRadiusValue(input: SnapRadiusValueInput): number {
  const candidates: { radius: number; distancePx: number }[] = [];
  const { transform, viewBox, centerX, centerY } = input;
  const rect = boundsAsWorldRect(input.bounds);

  for (const worldX of input.guidesV) {
    const screen = worldToScreen(worldX, centerY, transform, viewBox);
    pushSnapCandidate(
      candidates,
      worldX - centerX,
      Math.abs(input.pointerScreenX - screen.x),
    );
  }

  for (const worldY of input.guidesH) {
    const screen = worldToScreen(centerX, worldY, transform, viewBox);
    pushSnapCandidate(
      candidates,
      Math.abs(worldY - centerY),
      Math.abs(input.pointerScreenY - screen.y),
    );
  }

  const verticalEdges = [
    { worldX: rect.minX, radius: rect.minX - centerX },
    { worldX: rect.minX + rect.width, radius: rect.minX + rect.width - centerX },
  ];
  for (const edge of verticalEdges) {
    const screen = worldToScreen(edge.worldX, centerY, transform, viewBox);
    pushSnapCandidate(
      candidates,
      edge.radius,
      Math.abs(input.pointerScreenX - screen.x),
    );
  }

  const horizontalEdges = [
    { worldY: rect.minY, radius: Math.abs(rect.minY - centerY) },
    {
      worldY: rect.minY + rect.height,
      radius: Math.abs(rect.minY + rect.height - centerY),
    },
  ];
  for (const edge of horizontalEdges) {
    const screen = worldToScreen(centerX, edge.worldY, transform, viewBox);
    pushSnapCandidate(
      candidates,
      edge.radius,
      Math.abs(input.pointerScreenY - screen.y),
    );
  }

  if (candidates.length === 0) {
    return input.rawRadius;
  }
  candidates.sort((a, b) => a.distancePx - b.distancePx);
  return candidates[0]!.radius;
}