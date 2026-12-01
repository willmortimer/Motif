import { describe, expect, it } from "vitest";
import { buildSeal } from "./examples/seal.js";
import { area, bounds, measurePath } from "./measurements.js";
import { PaperBackend } from "./paper-backend.js";
import { circle, rect, rings } from "./primitives.js";
import { repeatRadial } from "./repeat.js";
import { parseSvgPath, pathToSvgD } from "./svg-path.js";
import { scale } from "./transforms.js";
import type { GeometryPath, PathSegment } from "./types.js";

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

  it("cubic bounds include the true extremum missed by coarse sampling", () => {
    // Endpoints (0,0)→(1,0): endpoint-only box has height 0. The cubic bows to
    // y=2.25 at t=0.5 (analytic). A coarse uniform sample that skips the critical
    // t (e.g. steps of 0.4) underestimates ymax.
    const path: GeometryPath = {
      id: "bow",
      fillRule: "nonzero",
      segments: [
        { type: "move", to: [0, 0] },
        {
          type: "cubic",
          control1: [0, 3],
          control2: [0.2, 3],
          to: [1, 0],
        },
      ],
    };
    const b = bounds(path);
    expect(b.y + b.height).toBeCloseTo(2.25, 5);

    const coarseY = [0, 0.4, 0.8, 1].map((t) => {
      const u = 1 - t;
      return (
        u * u * u * 0 +
        3 * u * u * t * 3 +
        3 * u * t * t * 3 +
        t * t * t * 0
      );
    });
    const coarseMax = Math.max(...coarseY);
    expect(coarseMax).toBeLessThan(2.25 - 1e-6);
    expect(b.y + b.height).toBeGreaterThan(coarseMax);
  });

  it("measurePath reports method, unit, tolerance, certainty without false exact curve labels", () => {
    const path: GeometryPath = {
      id: "curve",
      fillRule: "nonzero",
      segments: [
        { type: "move", to: [0, 0] },
        {
          type: "cubic",
          control1: [0, 1],
          control2: [1, 1],
          to: [1, 0],
        },
      ],
    };
    const rows = measurePath(path);
    for (const row of rows) {
      expect(row).toMatchObject({
        unit: "user",
      });
      expect(["analytic", "derivative-roots", "adaptive-integral", "shoelace", "fill-rule", "sampled"]).toContain(
        row.method,
      );
      expect(["exact", "tolerance", "unavailable"]).toContain(row.certainty);
      expect(row).toHaveProperty("tolerance");
      expect(row).toHaveProperty("name");
      expect(row).toHaveProperty("value");
    }
    const lengthRow = rows.find((r) => r.name === "length");
    expect(lengthRow?.method).toBe("adaptive-integral");
    expect(lengthRow?.certainty).toBe("tolerance");
    expect(lengthRow?.tolerance).not.toBeNull();

    const signed = rows.find((r) => r.name === "signedArea");
    expect(signed?.certainty).toBe("tolerance");
    expect(signed?.method).toBe("adaptive-integral");

    // Curve bounds may be exact via derivative-roots / analytic only.
    for (const row of rows) {
      if (row.certainty === "exact") {
        expect(["analytic", "derivative-roots", "shoelace", "fill-rule"]).toContain(
          row.method,
        );
        expect(row.method).not.toBe("sampled");
        expect(row.method).not.toBe("adaptive-integral");
      }
    }
  });

  it("evenodd hole filledArea is smaller than the outer contour area", () => {
    const donut = rings({
      id: "donut",
      center: [0, 0],
      outerRadius: 10,
      innerRadius: 4,
    });
    const rows = measurePath(donut);
    const filled = rows.find((r) => r.name === "filledArea");
    expect(filled?.method).toBe("fill-rule");
    expect(filled?.value).not.toBeNull();

    const outerOnly: GeometryPath = {
      id: "outer",
      fillRule: "evenodd",
      segments: donut.segments.slice(0, 4),
    };
    const outerArea = Math.abs(area(outerOnly));
    expect(filled!.value!).toBeLessThan(outerArea);
    expect(filled!.value!).toBeGreaterThan(0);
  });

  it("parse/serialize round trip preserves relative commands and arcs", () => {
    const relativeD = "m 10 20 l 30 0 q 10 10 20 0 a 5 5 0 0 1 10 10 z";
    const parsed = parseSvgPath(relativeD);
    expect(parsed.some((s) => s.type === "arc")).toBe(true);
    expect(parsed.some((s) => s.type === "quadratic")).toBe(true);

    const path: GeometryPath = {
      id: "rt",
      fillRule: "nonzero",
      segments: parsed,
    };
    const d2 = pathToSvgD(path);
    const again = parseSvgPath(d2);
    expect(again).toHaveLength(parsed.length);
    for (let i = 0; i < parsed.length; i++) {
      const a = parsed[i]!;
      const b = again[i]!;
      expect(a.type).toBe(b.type);
      if (a.type === "arc" && b.type === "arc") {
        expect(a.largeArc).toBe(b.largeArc);
        expect(a.sweep).toBe(b.sweep);
        expect(a.radii[0]).toBeCloseTo(b.radii[0], 5);
        expect(a.radii[1]).toBeCloseTo(b.radii[1], 5);
        expect(a.rotation).toBeCloseTo(b.rotation, 5);
        expect(a.to[0]).toBeCloseTo(b.to[0], 5);
        expect(a.to[1]).toBeCloseTo(b.to[1], 5);
      } else if (a.type === "close") {
        expect(b.type).toBe("close");
      } else if ("to" in a && "to" in b) {
        expect(a.to[0]).toBeCloseTo(b.to[0], 5);
        expect(a.to[1]).toBeCloseTo(b.to[1], 5);
      }
    }
  });

  it("reflection flips signed area", () => {
    const square = rect({ id: "sq", x: 0, y: 0, width: 10, height: 4 });
    const a0 = area(square);
    const reflected = scale(square, -1, 1);
    const a1 = area(reflected);
    expect(Math.sign(a0)).not.toBe(0);
    expect(Math.sign(a1)).toBe(-Math.sign(a0));
    expect(Math.abs(a1)).toBeCloseTo(Math.abs(a0), 6);
  });

  it("uniform scale multiplies polygon area by the determinant", () => {
    const square = rect({ id: "sq", x: 0, y: 0, width: 10, height: 4 });
    const a0 = area(square);
    const sx = 2;
    const sy = 2;
    const scaled = scale(square, sx, sy);
    // det = sx*sy; uniform scale preserves shape and scales signed area by det.
    expect(area(scaled)).toBeCloseTo(a0 * sx * sy, 6);
  });

  it("degenerate repeated points do not throw", () => {
    const segs: PathSegment[] = [
      { type: "move", to: [1, 1] },
      { type: "line", to: [1, 1] },
      {
        type: "cubic",
        control1: [1, 1],
        control2: [1, 1],
        to: [1, 1],
      },
      {
        type: "arc",
        radii: [0, 0],
        rotation: 0,
        largeArc: false,
        sweep: true,
        to: [1, 1],
      },
      { type: "close" },
    ];
    const path: GeometryPath = { id: "degen", fillRule: "nonzero", segments: segs };
    expect(() => bounds(path)).not.toThrow();
    expect(() => area(path)).not.toThrow();
    expect(() => measurePath(path)).not.toThrow();
    expect(() => scale(path, -1, 2)).not.toThrow();
    expect(() => pathToSvgD(path)).not.toThrow();
  });
});
