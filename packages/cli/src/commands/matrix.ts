import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  expandMatrix,
  hashContent,
  variantMatrix,
  type ExpandedVariant,
  type VariantMatrixDefinition,
} from "@motif/core";
import { getDesign } from "@motif/project";
import {
  encodePngToFormat,
  rasterizeSvgToPng,
  renderDesign,
  type RenderDesignResult,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { MatrixFlags, RenderFormat } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import {
  createRenderCacheContext,
  makeVariantRenderCacheKey,
  readMetaDimension,
  type RenderCacheStatus,
} from "../render-cache.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";

export interface MatrixArtifactResult {
  format: RenderFormat;
  path: string;
  absolutePath: string;
  width: number;
  height: number;
  hash: string;
  sha256: string;
}

export interface MatrixCellResult {
  selector: string;
  designId: string;
  variantId: string;
  matrixId: string;
  args: Record<string, unknown>;
  cache: RenderCacheStatus;
  artifacts: MatrixArtifactResult[];
}

export interface MatrixResult {
  ok: true;
  designId: string;
  cache: RenderCacheStatus;
  cells: MatrixCellResult[];
  artifacts: MatrixArtifactResult[];
}

function relativeOutputPath(
  projectRoot: string,
  absolutePath: string,
): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative.split(path.sep).join("/");
}

async function writeArtifact(
  absolutePath: string,
  data: string | Uint8Array,
): Promise<void> {
  await mkdir(path.dirname(absolutePath), { recursive: true });
  if (typeof data === "string") {
    await writeFile(absolutePath, data, "utf8");
    return;
  }
  await writeFile(absolutePath, data);
}

function artifactHash(data: string | Uint8Array): string {
  return hashContent(data);
}

/**
 * Coerce a CLI arg token: boolean / number / string (colors stay strings).
 */
export function coerceArgValue(raw: string): unknown {
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  if (raw === "null") {
    return null;
  }
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    return Number(raw);
  }
  return raw;
}

/**
 * Parse `--arg key=v1,v2` into matrix args.
 */
export function parseArgOverrides(
  args: readonly string[],
): Record<string, readonly unknown[]> {
  const result: Record<string, unknown[]> = {};

  for (const entry of args) {
    const eq = entry.indexOf("=");
    if (eq <= 0 || eq === entry.length - 1) {
      throw new CliError(
        `Invalid --arg "${entry}". Expected key=v1,v2`,
        ExitCode.Usage,
      );
    }
    const key = entry.slice(0, eq).trim();
    const valuesRaw = entry.slice(eq + 1);
    if (key.length === 0) {
      throw new CliError(
        `Invalid --arg "${entry}". Expected key=v1,v2`,
        ExitCode.Usage,
      );
    }
    const values = valuesRaw
      .split(",")
      .map((part) => part.trim())
      .filter((part) => part.length > 0)
      .map(coerceArgValue);
    if (values.length === 0) {
      throw new CliError(
        `Invalid --arg "${entry}". Expected at least one value`,
        ExitCode.Usage,
      );
    }
    result[key] = values;
  }

  return result;
}

function resolveMatrixCells(
  designId: string,
  matrices: readonly VariantMatrixDefinition[],
  argOverrides: Record<string, readonly unknown[]> | undefined,
): Array<ExpandedVariant & { matrixId: string }> {
  if (argOverrides !== undefined) {
    const temporary = variantMatrix({
      id: "matrix",
      args: argOverrides,
    });
    return expandMatrix(temporary).map((cell) => ({
      ...cell,
      matrixId: temporary.id,
    }));
  }

  if (matrices.length === 0) {
    throw new CliError(
      `Design "${designId}" has no variantMatrix exports; pass --arg key=v1,v2`,
      ExitCode.DesignDiscovery,
      { designId },
    );
  }

  const cells: Array<ExpandedVariant & { matrixId: string }> = [];
  for (const matrix of matrices) {
    for (const expanded of expandMatrix(matrix)) {
      cells.push({ ...expanded, matrixId: matrix.id });
    }
  }
  return cells;
}

export async function runMatrix(
  flags: MatrixFlags,
  options: { emit?: boolean } = {},
): Promise<MatrixResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const design = getDesign(project, flags.designId);

  if (!design) {
    throw new CliError(`Design not found: ${flags.designId}`, ExitCode.DesignDiscovery, {
      designId: flags.designId,
    });
  }

  const argOverrides =
    flags.args.length > 0 ? parseArgOverrides(flags.args) : undefined;
  const cells = resolveMatrixCells(
    design.id,
    design.matrices,
    argOverrides,
  );

  const cacheCtx = await createRenderCacheContext(project, design);
  const outputRoot = path.join(project.outputDir, "matrix", design.id);
  const pixelRatio = design.definition.canvas.pixelRatio ?? 1;
  const cellResults: MatrixCellResult[] = [];
  const allArtifacts: MatrixArtifactResult[] = [];
  let overallCache: RenderCacheStatus = "hit";

  for (const cell of cells) {
    const selector = `${design.id}/${cell.id}`;
    const artifacts: MatrixArtifactResult[] = [];
    let cellCache: RenderCacheStatus = "hit";
    let rendered: RenderDesignResult | undefined;
    let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;

    const ensureRendered = (): RenderDesignResult => {
      if (rendered) {
        return rendered;
      }
      try {
        rendered = renderDesign({
          design: design.definition,
          variantArgs: cell.args,
          request: {
            designId: design.id,
            variantId: cell.id,
          },
        });
        return rendered;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError(message, ExitCode.Render, {
          designId: design.id,
          variantId: cell.id,
          selector,
        });
      }
    };

    for (const format of flags.formats) {
      const absolutePath = path.join(outputRoot, `${cell.id}.${format}`);
      const cacheKey = makeVariantRenderCacheKey(cacheCtx, design, {
        args: cell.args,
        format,
      });

      try {
        const hit = await cacheCtx.cache.get(cacheKey);
        const width = hit ? readMetaDimension(hit.meta, "width") : undefined;
        const height = hit ? readMetaDimension(hit.meta, "height") : undefined;
        if (hit && width !== undefined && height !== undefined) {
          await writeArtifact(absolutePath, hit.bytes);
          const artifact: MatrixArtifactResult = {
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width,
            height,
            hash: hit.hash,
            sha256: hit.hash,
          };
          artifacts.push(artifact);
          allArtifacts.push(artifact);
          continue;
        }

        cellCache = "miss";
        overallCache = "miss";
        const current = ensureRendered();
        const svg = requireRenderedSvg(current, {
          designId: design.id,
          variantId: cell.id,
        });

        if (format === "svg") {
          await writeArtifact(absolutePath, svg);
          const contentHash = artifactHash(svg);
          await cacheCtx.cache.set(cacheKey, svg, {
            format,
            width: current.artifact.width,
            height: current.artifact.height,
            designId: design.id,
            variantId: cell.id,
          });
          const artifact: MatrixArtifactResult = {
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: current.artifact.width,
            height: current.artifact.height,
            hash: contentHash,
            sha256: contentHash,
          };
          artifacts.push(artifact);
          allArtifacts.push(artifact);
          continue;
        }

        pngRaster ??= rasterizeSvgToPng(svg, { pixelRatio });

        if (format === "png") {
          await writeArtifact(absolutePath, pngRaster.data);
          const contentHash = artifactHash(pngRaster.data);
          await cacheCtx.cache.set(cacheKey, pngRaster.data, {
            format,
            width: pngRaster.width,
            height: pngRaster.height,
            designId: design.id,
            variantId: cell.id,
          });
          const artifact: MatrixArtifactResult = {
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: pngRaster.width,
            height: pngRaster.height,
            hash: contentHash,
            sha256: contentHash,
          };
          artifacts.push(artifact);
          allArtifacts.push(artifact);
          continue;
        }

        if (format === "webp" || format === "jpeg" || format === "avif") {
          const encoded = await encodePngToFormat(pngRaster.data, format);
          await writeArtifact(absolutePath, encoded.data);
          const contentHash = artifactHash(encoded.data);
          await cacheCtx.cache.set(cacheKey, encoded.data, {
            format,
            width: encoded.width,
            height: encoded.height,
            designId: design.id,
            variantId: cell.id,
          });
          const artifact: MatrixArtifactResult = {
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: encoded.width,
            height: encoded.height,
            hash: contentHash,
            sha256: contentHash,
          };
          artifacts.push(artifact);
          allArtifacts.push(artifact);
          continue;
        }

        const _exhaustive: never = format;
        throw new CliError(
          `Unsupported format: ${_exhaustive}`,
          ExitCode.Usage,
        );
      } catch (error) {
        if (error instanceof CliError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError(
          `Failed to write matrix output: ${message}`,
          ExitCode.Render,
          {
            designId: design.id,
            variantId: cell.id,
            path: absolutePath,
            format,
          },
        );
      }
    }

    cellResults.push({
      selector,
      designId: design.id,
      variantId: cell.id,
      matrixId: cell.matrixId,
      args: cell.args,
      cache: cellCache,
      artifacts,
    });
  }

  const result: MatrixResult = {
    ok: true,
    designId: design.id,
    cache: overallCache,
    cells: cellResults,
    artifacts: allArtifacts,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(
        `Matrix ${design.id}: ${cellResults.length} cells (cache ${overallCache})`,
      );
      for (const cell of cellResults) {
        writeLine(`  ${cell.selector} [${cell.cache}]`);
        for (const artifact of cell.artifacts) {
          writeLine(`    ${artifact.format}: ${artifact.path}`);
        }
      }
    }

    for (const artifact of allArtifacts) {
      writeDiagnostic(`wrote ${artifact.absolutePath}`);
    }
  }

  return result;
}
