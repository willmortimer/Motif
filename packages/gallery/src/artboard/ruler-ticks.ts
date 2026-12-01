import type { RulerTick } from "@motif/ui";

import { screenToWorld, worldToScreen } from "./transform.ts";
import type { ViewBox, ViewportTransform } from "./types.ts";

function formatWorld(value: number): string {
  if (Math.abs(value) >= 1000) {
    return value.toFixed(0);
  }
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(1);
}

function pickStep(span: number): number {
  const raw = span / 8;
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-6)));
  const normalized = raw / magnitude;
  if (normalized <= 1) {
    return magnitude;
  }
  if (normalized <= 2) {
    return 2 * magnitude;
  }
  if (normalized <= 5) {
    return 5 * magnitude;
  }
  return 10 * magnitude;
}

export function buildRulerTicks(
  orientation: "horizontal" | "vertical",
  transform: ViewportTransform,
  viewBox: ViewBox,
  innerLength: number,
  innerThickness: number,
): RulerTick[] {
  const startScreen =
    orientation === "horizontal"
      ? { x: innerThickness, y: transform.rulerSize + 1 }
      : { x: transform.rulerSize + 1, y: innerThickness };
  const endScreen =
    orientation === "horizontal"
      ? { x: innerThickness + innerLength, y: transform.rulerSize + 1 }
      : { x: transform.rulerSize + 1, y: innerThickness + innerLength };

  const worldStart = screenToWorld(startScreen.x, startScreen.y, transform, viewBox);
  const worldEnd = screenToWorld(endScreen.x, endScreen.y, transform, viewBox);
  const span =
    orientation === "horizontal"
      ? worldEnd.x - worldStart.x
      : worldEnd.y - worldStart.y;
  const step = pickStep(Math.abs(span));
  const first = Math.ceil(worldStart.x / step) * step;
  const firstY = Math.ceil(worldStart.y / step) * step;

  const ticks: RulerTick[] = [];
  if (orientation === "horizontal") {
    for (let value = first; value <= worldEnd.x; value += step) {
      const screen = worldToScreen(value, viewBox[1], transform, viewBox);
      ticks.push({
        position: screen.x - innerThickness,
        label: formatWorld(value),
      });
    }
  } else {
    for (let value = firstY; value <= worldEnd.y; value += step) {
      const screen = worldToScreen(viewBox[0], value, transform, viewBox);
      ticks.push({
        position: screen.y - innerThickness,
        label: formatWorld(value),
      });
    }
  }
  return ticks;
}