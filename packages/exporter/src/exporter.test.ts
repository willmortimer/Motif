import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { optimizeSvg } from "@motif/renderer";

import { buildExportManifest } from "./manifest.ts";
import { selectOptimizeProfile, SVG_OPTIMIZE_PROFILES } from "./profiles.ts";
import { writeExportBundle } from "./write.ts";

describe("selectOptimizeProfile", () => {
  it("maps kinds and accepts profile names", () => {
    expect(selectOptimizeProfile("logo")).toBe("production-logo");
    expect(selectOptimizeProfile("editable-source")).toBe("editable-master");
    expect(selectOptimizeProfile("favicon")).toBe("favicon");
    expect(SVG_OPTIMIZE_PROFILES).toContain("archival");
  });
});

describe("writeExportBundle", () => {
  it("writes optimized output without overwriting the input file", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-export-"));
    const sourcePath = path.join(dir, "mark.design.svg");
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8">
      <!-- source comment -->
      <rect width="8" height="8" fill="#abc"/>
    </svg>`;
    await writeFile(sourcePath, source, "utf8");

    const profile = selectOptimizeProfile("logo");
    const optimized = optimizeSvg(source, { profile });
    expect(optimized).not.toContain("<!--");

    const manifest = buildExportManifest({
      designId: "mark",
      profile,
      sourceSvg: source,
      sourcePath,
      artifacts: [
        {
          relativePath: "mark.production.svg",
          data: optimized,
          format: "svg",
          mediaType: "image/svg+xml",
        },
      ],
    });

    const result = await writeExportBundle({
      outputDir: path.join(dir, "out"),
      sourcePath,
      files: [
        {
          relativePath: "mark.production.svg",
          data: optimized,
        },
      ],
      manifest,
    });

    const writtenSource = await readFile(sourcePath, "utf8");
    expect(writtenSource).toBe(source);
    expect(writtenSource).toContain("<!-- source comment -->");

    const outSvg = await readFile(
      path.join(dir, "out", "mark.production.svg"),
      "utf8",
    );
    expect(outSvg).toBe(optimized);
    expect(result.manifestPath).toBeTruthy();
  });

  it("refuses to overwrite the input path", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "motif-export-"));
    const sourcePath = path.join(dir, "same.svg");
    await writeFile(sourcePath, "<svg xmlns='http://www.w3.org/2000/svg'/>", "utf8");

    await expect(
      writeExportBundle({
        outputDir: dir,
        sourcePath,
        files: [{ relativePath: "same.svg", data: "<svg/>" }],
      }),
    ).rejects.toThrow(/Refusing to overwrite input file/);
  });
});
