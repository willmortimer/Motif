import { describe, expect, it } from "vitest";
import { buildSeal } from "./examples/seal.js";
import { bounds } from "./measurements.js";
import { PaperBackend } from "./paper-backend.js";
import { circle, rect } from "./primitives.js";
import { repeatRadial } from "./repeat.js";

describe("@motif/geometry", () => {
  it("circle bounds contain the center and have width about 2r", () => {
    const r = 50;
    const center = [10, -20] as const;
    const c = circle({ id: "c", center, radius: r });
    const b = bounds(c);
    expect(b.x).toBeLessThanOrEqual(center[0]);
    expect(b.y).toBeLessThanOrEqual(center[1]);
    expect(b.x + b.width).toBeGreaterThanOrEqual(center[0]);
    expect(b.y + b.height).toBeGreaterThanOrEqual(center[1]);
    expect(b.width).toBeGreaterThan(2 * r * 0.95);
    expect(b.width).toBeLessThan(2 * r * 1.05);
    expect(b.height).toBeGreaterThan(2 * r * 0.95);
    expect(b.height).toBeLessThan(2 * r * 1.05);
  });

  it("radial repeat of a unit square 4 times produces 4 paths", () => {
    const square = rect({ id: "sq", x: 1, y: -0.5, width: 1, height: 1 });
    const copies = repeatRadial({ path: square, center: [0, 0], count: 4 });
    expect(copies).toHaveLength(4);
    expect(copies.map((p) => p.id)).toEqual(["sq#0", "sq#1", "sq#2", "sq#3"]);
  });

  it("subtract of a small rect from a big rect returns at least one path", () => {
    const backend = new PaperBackend();
    const big = rect({ id: "big", x: 0, y: 0, width: 100, height: 100 });
    const small = rect({ id: "small", x: 25, y: 25, width: 20, height: 20 });
    const result = backend.subtract(big, small);
    expect(result.length).toBeGreaterThanOrEqual(1);
  });

  it("degenerate zero-size rect does not throw", () => {
    const backend = new PaperBackend();
    const zero = rect({ id: "zero", x: 0, y: 0, width: 0, height: 0 });
    expect(() => backend.subtract(zero, zero)).not.toThrow();
    expect(() => backend.union([zero])).not.toThrow();
    expect(() => backend.bounds(zero)).not.toThrow();
    expect(() => bounds(zero)).not.toThrow();
  });

  it("construction example returns a graph whose node ids are unique", () => {
    const { graph } = buildSeal("seal-test");
    const ids = graph.nodes.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
