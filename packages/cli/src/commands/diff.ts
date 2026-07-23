import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  diffPngImages,
  diffSvgBounds,
  rasterizeSvgToPng,
  renderDesign,
  type BoundsDiffMetrics,
  type RasterDiffMetrics,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { DiffFlags, DiffMode } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { requireSingleSelectorMatch } from "../resolve-selector.ts";

export interface DiffArtifactResult {
  kind: "preview";
  path: string;
  absolutePath: string;
}

export interface DiffSideResult {
  selector: string;
  designId: string;
  variantId: string;
}

export interface DiffResult {
  ok: true;
  mode: DiffMode;
  left: DiffSideResult;
  right: DiffSideResult;
  different: boolean;
  metrics: BoundsDiffMetrics | RasterDiffMetrics;
  artifacts?: DiffArtifactResult[];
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

function sanitizeFileSegment(value: string): string {
  return value.replaceAll(/[^\w.-]+/g, "_");
}

function previewFileName(
  leftSelector: string,
  rightSelector: string,
  mode: DiffMode,
): string {
  return `${sanitizeFileSegment(leftSelector)}-vs-${sanitizeFileSegment(rightSelector)}-${mode}.png`;
}

function renderSide(
  match: ReturnType<typeof requireSingleSelectorMatch>,
): { svg: string; side: DiffSideResult } {
  const { design, variant, designId, variantId } = match;
  const selector = `${designId}/${variantId}`;

  try {
    const rendered = renderDesign({
      design: design.definition,
      ...(variant.args !== undefined ? { variantArgs: variant.args } : {}),
      request: {
        designId,
        variantId,
        ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
        ...(variant.time !== undefined ? { time: variant.time } : {}),
        ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
      },
    });
    return {
      svg: requireRenderedSvg(rendered, { designId, variantId }),
      side: { selector, designId, variantId },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Render, {
      designId,
      variantId,
      selector,
    });
  }
}

export async function runDiff(
  flags: DiffFlags,
  options: { emit?: boolean } = {},
): Promise<DiffResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());

  const leftMatch = requireSingleSelectorMatch(project, flags.left);
  const rightMatch = requireSingleSelectorMatch(project, flags.right);

  const left = renderSide(leftMatch);
  const right = renderSide(rightMatch);

  let result: DiffResult;

  switch (flags.mode) {
    case "bounds": {
      const bounds = diffSvgBounds(left.svg, right.svg);
      result = {
        ok: true,
        mode: "bounds",
        left: left.side,
        right: right.side,
        different: bounds.different,
        metrics: bounds.metrics,
      };
      break;
    }
    case "pixel":
    case "alpha": {
      const leftPixelRatio =
        leftMatch.design.definition.canvas.pixelRatio ?? 1;
      const rightPixelRatio =
        rightMatch.design.definition.canvas.pixelRatio ?? 1;

      let leftPng;
      let rightPng;
      try {
        leftPng = rasterizeSvgToPng(left.svg, { pixelRatio: leftPixelRatio });
        rightPng = rasterizeSvgToPng(right.svg, {
          pixelRatio: rightPixelRatio,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError(`Rasterize failed: ${message}`, ExitCode.Render, {
          left: left.side.selector,
          right: right.side.selector,
        });
      }

      let raster;
      try {
        raster = await diffPngImages(leftPng.data, rightPng.data, flags.mode);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new CliError(`Diff failed: ${message}`, ExitCode.Render, {
          left: left.side.selector,
          right: right.side.selector,
          mode: flags.mode,
        });
      }

      const previewName = previewFileName(
        left.side.selector,
        right.side.selector,
        flags.mode,
      );
      const absolutePath = path.join(project.outputDir, "diff", previewName);
      await mkdir(path.dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, raster.previewPng);

      const artifact: DiffArtifactResult = {
        kind: "preview",
        path: relativeOutputPath(project.root, absolutePath),
        absolutePath,
      };

      result = {
        ok: true,
        mode: flags.mode,
        left: left.side,
        right: right.side,
        different: raster.different,
        metrics: raster.metrics,
        artifacts: [artifact],
      };
      break;
    }
    default: {
      const exhaustive: never = flags.mode;
      throw new CliError(
        `Unsupported diff mode: ${String(exhaustive)}`,
        ExitCode.Usage,
      );
    }
  }

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(
        `Diff ${result.left.selector} vs ${result.right.selector} (${result.mode})`,
      );
      writeLine(`  different: ${result.different}`);
      writeLine(`  metrics: ${JSON.stringify(result.metrics)}`);
      if (result.artifacts) {
        for (const artifact of result.artifacts) {
          writeLine(`  preview: ${artifact.path}`);
        }
      }
    }

    if (result.artifacts) {
      for (const artifact of result.artifacts) {
        writeDiagnostic(`wrote ${artifact.absolutePath}`);
      }
    }
  }

  return result;
}
