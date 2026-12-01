import { describe, expect, it } from "vitest";

import { buildObservations } from "./observations.ts";

describe("buildObservations", () => {
  it("measures a cubic bow extremum via derivative-roots, not sampled exact", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">
      <path id="bow" d="M0 0 C0 3 0.2 3 1 0" fill="none"/>
    </svg>`;
    const obs = buildObservations(svg);
    const extrema = obs.measurements.filter((m) => m.kind === "extremum");
    expect(extrema.length).toBeGreaterThan(0);
    expect(extrema.every((m) => m.method === "derivative-roots")).toBe(true);
    expect(extrema.every((m) => m.method !== "sampled")).toBe(true);
    const maxY = Math.max(...extrema.map((m) => m.point?.[1] ?? -Infinity));
    expect(maxY).toBeCloseTo(2.25, 5);

    const length = obs.measurements.find((m) => m.name === "length");
    expect(length?.certainty).toBe("tolerance");
    expect(length?.method).toBe("adaptive-integral");
    expect(obs.overlaySvg).toContain("circle");
  });
});
