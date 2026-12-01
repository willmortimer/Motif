import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import {
  findMotifSvgRepoRoot,
  motifSvgRender,
  motifSvgResolved,
  motifSvgVersion,
  resetMotifSvgVersionCache,
  resolveMotifSvgBinary,
} from "./motif-svg.ts";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const previousMotifSvg = process.env.MOTIF_SVG;

afterEach(() => {
  resetMotifSvgVersionCache();
  if (previousMotifSvg === undefined) {
    delete process.env.MOTIF_SVG;
  } else {
    process.env.MOTIF_SVG = previousMotifSvg;
  }
});

describe("findMotifSvgRepoRoot", () => {
  it("walks up from packages/renderer/src to the Motif repo root", () => {
    const root = findMotifSvgRepoRoot(moduleDir);
    expect(root).toBeTypeOf("string");
    expect(
      existsSync(path.join(root!, "native", "motif-svg", "Cargo.toml")),
    ).toBe(true);
  });
});

describe("resolveMotifSvgBinary", () => {
  it("prefers MOTIF_SVG when that path exists", () => {
    // Cargo.toml is a real file; using it only exercises path preference, not execution.
    const root = findMotifSvgRepoRoot(moduleDir);
    expect(root).toBeTypeOf("string");
    const marker = path.join(root!, "native", "motif-svg", "Cargo.toml");
    process.env.MOTIF_SVG = marker;
    expect(resolveMotifSvgBinary()).toBe(marker);
  });

  it("skips a missing MOTIF_SVG and falls through to release/debug", () => {
    process.env.MOTIF_SVG = path.join(moduleDir, "definitely-missing-motif-svg");
    const resolved = resolveMotifSvgBinary();
    // Binary may or may not be built in this worktree; just ensure no throw and
    // that a missing env path does not win.
    if (resolved !== undefined) {
      expect(resolved).not.toBe(process.env.MOTIF_SVG);
      expect(existsSync(resolved)).toBe(true);
    }
  });
});

describe("motifSvgVersion", () => {
  it("returns available:false without throwing when the binary is missing", () => {
    process.env.MOTIF_SVG = path.join(moduleDir, "definitely-missing-motif-svg");
    // Force missing by pointing env at a missing path and stubbing resolution:
    // if release/debug happen to exist, version may be available — so only assert
    // the non-throwing contract when resolveMotifSvgBinary is undefined.
    const binary = resolveMotifSvgBinary();
    if (binary === undefined) {
      const version = motifSvgVersion();
      expect(version).toEqual({ available: false });
      expect("name" in version).toBe(false);
      expect("resvg" in version).toBe(false);
      expect("path" in version).toBe(false);
    } else {
      const version = motifSvgVersion();
      expect(version.available).toBeTypeOf("boolean");
      expect(version.path).toBe(binary);
    }
  });
});

describe("motifSvgRender", () => {
  it("throws a clear error when the binary is unavailable", () => {
    process.env.MOTIF_SVG = path.join(moduleDir, "definitely-missing-motif-svg");
    if (resolveMotifSvgBinary() !== undefined) {
      return;
    }
    expect(() =>
      motifSvgRender("/tmp/in.svg", 16, 16, "/tmp/out.png"),
    ).toThrow(/motif-svg binary not found/i);
  });
});

describe("motifSvgResolved", () => {
  it("returns translated origin 40,25 when the binary can resolve nested use", () => {
    if (resolveMotifSvgBinary() === undefined || !motifSvgVersion().available) {
      return;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
  <defs>
    <rect id="cell" width="10" height="8" fill="#111"/>
  </defs>
  <g transform="translate(40 25)">
    <use href="#cell"/>
  </g>
</svg>`;
    const resolved = motifSvgResolved(svg);
    expect(resolved.ok).toBe(true);
    expect(resolved.resvg).toBe("0.50.0");
    expect(resolved.inkBounds).toEqual(
      expect.objectContaining({ x: 40, y: 25 }),
    );
    const hit =
      resolved.nodes.some(
        (node) =>
          Math.abs(node.bounds.x - 40) < 1e-3 &&
          Math.abs(node.bounds.y - 25) < 1e-3,
      ) ||
      resolved.nodes.some((node) =>
        node.anchors.some(
          (point) =>
            Math.abs(point[0] - 40) < 1e-3 && Math.abs(point[1] - 25) < 1e-3,
        ),
      );
    expect(hit).toBe(true);
  });
});
