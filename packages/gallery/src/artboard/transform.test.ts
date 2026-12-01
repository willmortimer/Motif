import { describe, expect, it } from "vitest";

import {
  resolveViewportTransform,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from "./transform.ts";
import type { ArtboardViewportSpec, ViewportTransformInput } from "./types.ts";

const spec: ArtboardViewportSpec = {
  pixelWidth: 256,
  pixelHeight: 256,
  viewBox: [-32, -32, 256, 256],
};

function baseInput(
  overrides: Partial<ViewportTransformInput> = {},
): ViewportTransformInput {
  return {
    spec,
    containerWidth: 400,
    containerHeight: 300,
    panX: 0,
    panY: 0,
    zoom: 1,
    fitMode: "canvas",
    ...overrides,
  };
}

describe("resolveViewportTransform / fit-canvas", () => {
  it("maps viewBox origin to the artwork top-left after fit", () => {
    const transform = resolveViewportTransform(baseInput());
    const origin = worldToScreen(-32, -32, transform, spec.viewBox);
    expect(origin.x).toBeCloseTo(transform.offsetX, 5);
    expect(origin.y).toBeCloseTo(transform.offsetY, 5);
  });

  it("round-trips world and screen through pan and zoom", () => {
    const input = baseInput({ panX: 12, panY: -8, zoom: 1.35 });
    const transform = resolveViewportTransform(input);
    const world = { x: 40, y: 88 };
    const screen = worldToScreen(world.x, world.y, transform, spec.viewBox);
    const back = screenToWorld(screen.x, screen.y, transform, spec.viewBox);
    expect(back.x).toBeCloseTo(world.x, 5);
    expect(back.y).toBeCloseTo(world.y, 5);
  });
});

describe("zoomAtScreenPoint", () => {
  it("keeps the world point under the cursor fixed", () => {
    const input = baseInput({ zoom: 1 });
    const transform = resolveViewportTransform(input);
    const cursor = { x: 210, y: 160 };
    const before = screenToWorld(cursor.x, cursor.y, transform, spec.viewBox);
    const nextPan = zoomAtScreenPoint(input, cursor.x, cursor.y, 1.5);
    const afterTransform = resolveViewportTransform({
      ...input,
      zoom: 1.5,
      panX: nextPan.panX,
      panY: nextPan.panY,
    });
    const after = worldToScreen(before.x, before.y, afterTransform, spec.viewBox);
    expect(after.x).toBeCloseTo(cursor.x, 4);
    expect(after.y).toBeCloseTo(cursor.y, 4);
  });
});

describe("fit-ink", () => {
  it("centers the ink bounds rather than the full canvas", () => {
    const inkBounds = { minX: 64, minY: 80, width: 32, height: 16 };
    const input = baseInput({ fitMode: "ink", inkBounds });
    const transform = resolveViewportTransform(input);
    const center = worldToScreen(
      inkBounds.minX + inkBounds.width / 2,
      inkBounds.minY + inkBounds.height / 2,
      transform,
      spec.viewBox,
    );
    const ruler = transform.rulerSize;
    const innerWidth = 400 - ruler;
    const innerHeight = 300 - ruler;
    expect(center.x).toBeCloseTo(ruler + innerWidth / 2, 4);
    expect(center.y).toBeCloseTo(ruler + innerHeight / 2, 4);
  });
});

describe("actual-size", () => {
  it("uses one CSS pixel per SVG user unit", () => {
    const transform = resolveViewportTransform(
      baseInput({ fitMode: "actual-size", zoom: 2 }),
    );
    const a = worldToScreen(-32, -32, transform, spec.viewBox);
    const b = worldToScreen(-30, -32, transform, spec.viewBox);
    expect(b.x - a.x).toBeCloseTo(4, 5);
  });
});