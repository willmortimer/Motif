import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderCanvas2dDesign } from "@motif/adapter-canvas";
import {
  getDesign,
  listDesigns,
  listVariants,
  loadProject,
} from "@motif/project";
import { renderDesign } from "@motif/renderer";
import { describe, expect, it } from "vitest";

import scaffoldMark from "./designs/scaffold-mark.design.ts";
import scaffoldLab from "./designs/scaffold-lab.design.ts";
import {
  buildScaffold,
  renderScaffoldSvg,
} from "./designs/scaffold-system.ts";

const exampleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)));

describe("scaffold system", () => {
  it("builds a deterministic scaffold for a fixed seed stream", () => {
    let state = 12345 >>> 0;
    const random = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const params = {
      divisions: 2,
      tiltDeg: 30,
      depthFade: 0.75,
      nodeSize: 1,
      glowNodes: 4,
      pulseCount: 3,
      pulseSpeed: 0.8,
      signal: "#3b82f6",
      highlight: "#93c5fd",
      ground: "#0f172a",
      time: 1,
      motion: true,
    };
    const system = buildScaffold(256, params, random);
    expect(system.nodes.length).toBe(27);
    expect(system.edges.length).toBeGreaterThan(0);
    expect(system.glowing.length).toBe(4);
    expect(system.pulses.length).toBeGreaterThan(0);

    const svg = renderScaffoldSvg(system, params);
    expect(svg).toContain("<svg");
    expect(svg).toContain("#0f172a");
  });
});

describe("generative-mark Motif designs", () => {
  it("loads scaffold-mark and scaffold-lab with expected variants", async () => {
    const project = await loadProject(exampleRoot);
    expect(listDesigns(project).map((d) => d.id).sort()).toEqual([
      "scaffold-lab",
      "scaffold-mark",
    ]);
    expect(
      listVariants(project, "scaffold-mark")
        .map((v) => v.id)
        .filter((id) => !id.startsWith("SeedStudy/"))
        .sort(),
    ).toEqual(["awake", "primary", "unit-cell", "warm"]);
  });

  it("renders scaffold-mark/primary to deterministic SVG", () => {
    const result = renderDesign({
      design: scaffoldMark,
      variantArgs: {
        divisions: 2,
        tilt: 30,
        depthFade: 0.75,
        nodeSize: 1,
        glowNodes: 0,
        pulseCount: 0,
        pulseSpeed: 0.8,
        signal: "#3b82f6",
        highlight: "#93c5fd",
        ground: "#0f172a",
        motion: false,
      },
      request: { seed: 12345 },
    });
    expect(result.artifact.kind).toBe("vector");
    expect(result.svg).toContain("<svg");
    expect(result.svg).toContain("#3b82f6");
  });

  it("renders scaffold-lab via canvas-2d", () => {
    const rendered = renderCanvas2dDesign({
      design: scaffoldLab,
      request: { seed: 12345, time: 0 },
    });
    expect(rendered.artifact.kind).toBe("raster");
    expect(rendered.raster?.[0]).toBe(0x89);
  });

  it("awake variant differs from primary under the same seed", async () => {
    const project = await loadProject(exampleRoot);
    const design = getDesign(project, "scaffold-mark");
    expect(design).toBeDefined();
    if (!design) {
      return;
    }
    const primary = design.variants.find((v) => v.id === "primary");
    const awake = design.variants.find((v) => v.id === "awake");
    const a = renderDesign({
      design: design.definition,
      ...(primary?.args !== undefined ? { variantArgs: primary.args } : {}),
      request: {
        seed: primary?.seed ?? 12345,
        ...(primary?.time !== undefined ? { time: primary.time } : {}),
      },
    });
    const b = renderDesign({
      design: design.definition,
      ...(awake?.args !== undefined ? { variantArgs: awake.args } : {}),
      request: {
        seed: awake?.seed ?? 12345,
        ...(awake?.time !== undefined ? { time: awake.time } : {}),
      },
    });
    expect(a.artifact.hash).not.toBe(b.artifact.hash);
  });
});
