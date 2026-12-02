import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DiscoveryReportSchema, PaletteColorSchema } from "@motif/contracts";
import { describe, expect, it } from "vitest";

import {
  discoverInventory,
  encodeSolidPng,
  extractPaletteFromImage,
} from "./discover.ts";

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/discover",
);

describe("discoverInventory", () => {
  it("records CSS custom properties as source colors", async () => {
    const report = await discoverInventory({ root: fixtureRoot });
    DiscoveryReportSchema.parse(report);
    expect(report.readOnly).toBe(true);

    const ink = report.colors.find(
      (color) => color.name === "ink" && color.original.includes("#171b20"),
    );
    expect(ink).toBeDefined();
    expect(ink?.kind).toBe("source");
    expect(ink?.original).toBe("#171b20");
    expect(ink?.provenance).toContain("tokens.css");
    expect(ink?.provenance).toContain("--ink");
    PaletteColorSchema.parse(ink);

    expect(report.colors.every((color) => color.kind === "source")).toBe(true);
    expect(report.assets).toContain("assets/mark.svg");
  });

  it("records Apple colorset Contents.json as source", async () => {
    const report = await discoverInventory({ root: fixtureRoot });
    const ink = report.colors.find(
      (color) =>
        color.name === "Ink" && color.provenance.includes("Ink.colorset"),
    );
    expect(ink?.kind).toBe("source");
    expect(ink?.original.length).toBeGreaterThan(0);
  });

  it("honors .gitignore and skips ignored CSS", async () => {
    const report = await discoverInventory({ root: fixtureRoot });
    expect(
      report.colors.some((color) => color.name === "should-not-appear"),
    ).toBe(false);
  });
});

describe("extractPaletteFromImage", () => {
  it("returns observed colors from a generated PNG and does not mix kinds", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-discover-"));
    const pngPath = path.join(dir, "swatch.png");
    const png = encodeSolidPng({
      width: 4,
      height: 4,
      r: 23,
      g: 27,
      b: 32,
    });
    await writeFile(pngPath, png);

    const observed = await extractPaletteFromImage(pngPath);
    expect(observed.length).toBeGreaterThan(0);
    expect(observed.every((color) => color.kind === "observed")).toBe(true);
    expect(observed[0]?.original).toBe("rgb(23 27 32)");
    PaletteColorSchema.parse(observed[0]);

    const inventory = await discoverInventory({ root: fixtureRoot });
    expect(inventory.colors.every((color) => color.kind === "source")).toBe(
      true,
    );
    expect(observed.every((color) => color.kind === "observed")).toBe(true);
    expect(
      inventory.colors.some((color) => color.kind === "observed"),
    ).toBe(false);
  });
});
