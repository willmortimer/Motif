import { describe, expect, it } from "vitest";

import {
  inkBoundsToWorldRect,
  overlaysFromInspectionGeometry,
} from "./geometry-overlays.ts";

describe("overlaysFromInspectionGeometry", () => {
  it("maps inspection anchors and extrema as world-space overlays", () => {
    const overlays = overlaysFromInspectionGeometry({
      anchors: [[40, 25], [50, 25]],
      extrema: [[45, 20]],
      inkBounds: { x: 40, y: 25, width: 10, height: 8 },
    });
    expect(overlays).toEqual([
      { id: "inspect-anchor-0", worldX: 40, worldY: 25 },
      { id: "inspect-anchor-1", worldX: 50, worldY: 25 },
      { id: "inspect-extremum-0", worldX: 45, worldY: 20 },
    ]);
    expect(inkBoundsToWorldRect({ x: 40, y: 25, width: 10, height: 8 })).toEqual(
      { minX: 40, minY: 25, width: 10, height: 8 },
    );
  });
});
