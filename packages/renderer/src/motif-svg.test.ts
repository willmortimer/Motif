import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import {
  findMotifSvgRepoRoot,
  motifSvgRender,
  motifSvgVersion,
  resolveMotifSvgBinary,
} from "./motif-svg.ts";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const previousMotifSvg = process.env.MOTIF_SVG;

afterEach(() => {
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
