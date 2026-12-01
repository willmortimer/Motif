import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { ExportManifest } from "./manifest.ts";

export interface WriteExportFile {
  relativePath: string;
  data: string | Uint8Array;
}

export interface WriteExportOptions {
  /** Directory that will receive artifacts (created if missing). */
  outputDir: string;
  files: readonly WriteExportFile[];
  /** Optional manifest written as `export-manifest.json`. */
  manifest?: ExportManifest;
  /**
   * Absolute path of the input design/source file.
   * Write refuses if any output resolves to this path.
   */
  sourcePath?: string;
}

export interface WriteExportResult {
  written: string[];
  manifestPath?: string;
}

function resolveSafe(
  outputDir: string,
  relativePath: string,
): string {
  const resolvedOut = path.resolve(outputDir);
  const target = path.resolve(outputDir, relativePath);
  if (target !== resolvedOut && !target.startsWith(resolvedOut + path.sep)) {
    throw new Error(
      `Refusing to write outside outputDir: ${relativePath}`,
    );
  }
  return target;
}

/**
 * Write export artifacts under `outputDir`.
 * Never overwrites the input/source file even if a relative path would collide.
 */
export async function writeExportBundle(
  options: WriteExportOptions,
): Promise<WriteExportResult> {
  const sourceResolved =
    options.sourcePath !== undefined
      ? path.resolve(options.sourcePath)
      : undefined;

  await mkdir(options.outputDir, { recursive: true });

  const written: string[] = [];

  for (const file of options.files) {
    const target = resolveSafe(options.outputDir, file.relativePath);
    if (sourceResolved !== undefined && target === sourceResolved) {
      throw new Error(
        `Refusing to overwrite input file: ${sourceResolved}`,
      );
    }
    await mkdir(path.dirname(target), { recursive: true });
    if (typeof file.data === "string") {
      await writeFile(target, file.data, "utf8");
    } else {
      await writeFile(target, file.data);
    }
    written.push(target);
  }

  const result: WriteExportResult = { written };

  if (options.manifest !== undefined) {
    const manifestPath = resolveSafe(
      options.outputDir,
      "export-manifest.json",
    );
    if (sourceResolved !== undefined && manifestPath === sourceResolved) {
      throw new Error(
        `Refusing to overwrite input file with manifest: ${sourceResolved}`,
      );
    }
    await writeFile(
      manifestPath,
      `${JSON.stringify(options.manifest, null, 2)}\n`,
      "utf8",
    );
    written.push(manifestPath);
    result.manifestPath = manifestPath;
  }

  return result;
}
