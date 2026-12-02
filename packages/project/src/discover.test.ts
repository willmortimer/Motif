import { execFile } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import { DiscoveryReportSchema, PaletteColorSchema } from "@motif/contracts";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { discoverInventory, extractPaletteFromImage } from "./discover.ts";

const execFileAsync = promisify(execFile);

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

  it("honors git check-ignore and skips ignored CSS", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-discover-git-"));
    await execFileAsync("git", ["init"], { cwd: dir });
    await writeFile(path.join(dir, ".gitignore"), "ignored/\n", "utf8");
    await writeFile(
      path.join(dir, "tokens.css"),
      ":root { --ink: #111111; --space: 16px; --fade: 200ms; --alias: var(--missing); }\n",
      "utf8",
    );
    await mkdir(path.join(dir, "ignored"), { recursive: true });
    await writeFile(
      path.join(dir, "ignored", "hidden.css"),
      ":root { --should-not-appear: #ff0000; }\n",
      "utf8",
    );

    const report = await discoverInventory({ root: dir });
    expect(
      report.colors.some((color) => color.name === "should-not-appear"),
    ).toBe(false);
    expect(report.colors.some((color) => color.name === "ink")).toBe(true);
    expect(report.colors.some((color) => color.name === "space")).toBe(false);
    expect(report.colors.some((color) => color.name === "fade")).toBe(false);
    expect(report.colors.some((color) => color.name === "alias")).toBe(false);
  });

  it("respects discovery include paths and maxFileBytes", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-discover-bound-"));
    await mkdir(path.join(dir, "keep"), { recursive: true });
    await mkdir(path.join(dir, "skip"), { recursive: true });
    await writeFile(
      path.join(dir, "keep", "tokens.css"),
      ":root { --kept: #abcdef; }\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "skip", "tokens.css"),
      ":root { --skipped: #123456; }\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "keep", "huge.css"),
      `:root { --too-big: #000000; }\n${"x".repeat(64)}`,
      "utf8",
    );

    const report = await discoverInventory({
      root: dir,
      discovery: { include: ["keep"], maxFileBytes: 40 },
    });
    expect(report.colors.some((color) => color.name === "kept")).toBe(true);
    expect(report.colors.some((color) => color.name === "skipped")).toBe(false);
    expect(report.colors.some((color) => color.name === "too-big")).toBe(false);
  });

  it("scans hostRoot with include and keeps asset paths host-relative", async () => {
    const host = await mkdtemp(path.join(tmpdir(), "motif-discover-host-"));
    const capsule = path.join(host, "motif");
    await mkdir(path.join(host, "assets"), { recursive: true });
    await mkdir(path.join(host, "secret"), { recursive: true });
    await mkdir(capsule, { recursive: true });
    await writeFile(
      path.join(host, "assets", "mark.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
      "utf8",
    );
    await writeFile(
      path.join(host, "secret", "secret.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
      "utf8",
    );

    const report = await discoverInventory({
      root: capsule,
      discovery: { hostRoot: "..", include: ["assets/**"] },
    });

    DiscoveryReportSchema.parse(report);
    expect(report.projectRoot).toBe(capsule);
    expect(report.hostRoot).toBe(host);
    expect(report.assets).toContain("assets/mark.svg");
    expect(report.assets).not.toContain("secret/secret.svg");
    expect(
      report.assets.every((asset) => !asset.includes("secret.svg")),
    ).toBe(true);
  });

  it("reads hex color literals from host JSON themes", async () => {
    const host = await mkdtemp(path.join(tmpdir(), "motif-discover-theme-"));
    const capsule = path.join(host, "motif");
    await mkdir(path.join(host, "themes"), { recursive: true });
    await mkdir(capsule, { recursive: true });
    await writeFile(
      path.join(host, "themes", "kage.json"),
      JSON.stringify({
        name: "Kage",
        themes: [
          {
            name: "Kage Light",
            mode: "light",
            colors: { background: "#f4f1ea", foreground: "#1a1d23" },
          },
        ],
      }),
      "utf8",
    );

    const report = await discoverInventory({
      root: capsule,
      mode: "tokens",
      discovery: { hostRoot: "..", include: ["themes/**"] },
    });

    expect(report.colors.map((color) => color.original).sort()).toEqual([
      "#1a1d23",
      "#f4f1ea",
    ]);
    expect(report.colors.some((color) => color.original === "light")).toBe(
      false,
    );
  });

  it("requires include when hostRoot is set", async () => {
    const host = await mkdtemp(path.join(tmpdir(), "motif-discover-host-"));
    const capsule = path.join(host, "motif");
    await mkdir(capsule, { recursive: true });

    await expect(
      discoverInventory({
        root: capsule,
        discovery: { hostRoot: ".." },
      }),
    ).rejects.toThrow(/hostRoot requires include/);
  });
});

describe("extractPaletteFromImage", () => {
  it("returns observed colors from a generated PNG and does not mix kinds", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-discover-"));
    const pngPath = path.join(dir, "swatch.png");
    await sharp({
      create: {
        width: 4,
        height: 4,
        channels: 3,
        background: { r: 23, g: 27, b: 32 },
      },
    })
      .png()
      .toFile(pngPath);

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
