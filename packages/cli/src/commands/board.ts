import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";
import {
  getBoard,
  getDesign,
  type LoadedDesign,
  type MotifProject,
} from "@motif/project";
import {
  collectPaletteSwatches,
  composeAppMockupBoard,
  composeBrandThemeBoard,
  composeContactSheetBoard,
  composeIdentityComparisonBoard,
  composeSafeAreaBoard,
  encodePngToFormat,
  isBuiltinBoardId,
  normalizeSvg,
  rasterizeSvgToPng,
  renderBoard,
  renderDesign,
  type BoardDesignSource,
  type BuiltinBoardId,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { BoardFlags, RenderFormat } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { parseDesignSelector } from "../resolve-selector.ts";
import {
  boardArtifactsFromSvg,
  fetchBoardSvgViaService,
  toBoardResult,
} from "./board-service.ts";

export interface BoardArtifactResult {
  format: RenderFormat;
  path: string;
  absolutePath: string;
  width: number;
  height: number;
  hash: string;
  sha256: string;
}

export interface BoardResult {
  ok: true;
  boardId: string;
  artifacts: BoardArtifactResult[];
}

function requireDesign(project: MotifProject, designId: string): LoadedDesign {
  const design = getDesign(project, designId);
  if (!design) {
    throw new CliError(`Design not found: ${designId}`, ExitCode.DesignDiscovery, {
      designId,
    });
  }
  return design;
}

function toDesignSource(design: LoadedDesign): BoardDesignSource {
  return {
    definition: design.definition,
    variants: design.variants.map((variant) => ({
      id: variant.id,
      ...(variant.args !== undefined ? { args: variant.args } : {}),
      ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
      ...(variant.time !== undefined ? { time: variant.time } : {}),
      ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
    })),
  };
}

function designMap(project: MotifProject): Map<string, BoardDesignSource> {
  return new Map(
    [...project.designs.entries()].map(([id, design]) => [
      id,
      toDesignSource(design),
    ]),
  );
}

function relativeOutputPath(projectRoot: string, absolutePath: string): string {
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

function pickVariantId(
  design: LoadedDesign,
  preferred?: string,
): string | undefined {
  if (preferred) {
    if (!design.variants.some((variant) => variant.id === preferred)) {
      throw new CliError(
        `Variant not found: ${design.id}/${preferred}`,
        ExitCode.DesignDiscovery,
        { designId: design.id, variantId: preferred },
      );
    }
    return preferred;
  }
  const primary = design.variants.find((variant) => variant.id === "Primary");
  if (primary) {
    return primary.id;
  }
  return design.variants[0]?.id;
}

function renderDesignSvg(
  design: LoadedDesign,
  variantId: string | undefined,
): string {
  const variant =
    variantId === undefined
      ? undefined
      : design.variants.find((entry) => entry.id === variantId);

  return requireRenderedSvg(
    renderDesign({
      design: design.definition,
      ...(variant?.args !== undefined ? { variantArgs: variant.args } : {}),
      request: {
        designId: design.id,
        ...(variantId !== undefined ? { variantId } : {}),
        ...(variant?.seed !== undefined ? { seed: variant.seed } : {}),
        ...(variant?.time !== undefined ? { time: variant.time } : {}),
        ...(variant?.frame !== undefined ? { frame: variant.frame } : {}),
      },
    }),
    { designId: design.id, ...(variantId !== undefined ? { variantId } : {}) },
  );
}

function parseTarget(target: string): { designId: string; variantId?: string } {
  return parseDesignSelector(target);
}

function synthesizeBuiltinSvg(
  project: MotifProject,
  boardId: BuiltinBoardId,
  flags: BoardFlags,
): string {
  switch (boardId) {
    case "brand-theme": {
      if (!flags.design) {
        throw new CliError(
          "brand-theme requires --design <id>",
          ExitCode.Usage,
        );
      }
      const design = requireDesign(project, flags.design);
      const variantId = pickVariantId(design);
      const markSvg = renderDesignSvg(design, variantId);
      const variant =
        variantId === undefined
          ? undefined
          : design.variants.find((entry) => entry.id === variantId);
      const swatches = collectPaletteSwatches(
        design.definition,
        variant?.args,
      );
      return composeBrandThemeBoard({
        title: design.title,
        designId: design.id,
        markSvg,
        swatches,
        lockupLabel: design.title,
      });
    }
    case "contact-sheet": {
      if (!flags.design) {
        throw new CliError(
          "contact-sheet requires --design <id>",
          ExitCode.Usage,
        );
      }
      const design = requireDesign(project, flags.design);
      const cells =
        design.variants.length > 0
          ? design.variants.map((variant) => ({
              id: variant.id,
              label: variant.title ?? variant.id,
              svg: renderDesignSvg(design, variant.id),
            }))
          : [
              {
                id: "default",
                label: "default",
                svg: renderDesignSvg(design, undefined),
              },
            ];
      return composeContactSheetBoard({
        title: design.title,
        designId: design.id,
        cells,
      });
    }
    case "identity-comparison": {
      const targets = flags.designs ?? (flags.design ? [flags.design] : []);
      if (targets.length < 2) {
        throw new CliError(
          "identity-comparison requires --designs a,b (at least two designs)",
          ExitCode.Usage,
        );
      }
      const panels = targets.map((target) => {
        const { designId, variantId: explicitVariant } = parseTarget(target);
        const design = requireDesign(project, designId);
        const variantId = pickVariantId(design, explicitVariant);
        return {
          designId: design.id,
          title: design.title,
          ...(variantId !== undefined ? { variantId } : {}),
          svg: renderDesignSvg(design, variantId),
        };
      });
      return composeIdentityComparisonBoard({ panels });
    }
    case "safe-area": {
      if (!flags.design) {
        throw new CliError(
          "safe-area requires --design <id>",
          ExitCode.Usage,
        );
      }
      const design = requireDesign(project, flags.design);
      const variantId = pickVariantId(design);
      return composeSafeAreaBoard({
        title: design.title,
        designId: design.id,
        markSvg: renderDesignSvg(design, variantId),
        ...(design.definition.canvas.background !== undefined &&
        design.definition.canvas.background !== "transparent"
          ? { background: design.definition.canvas.background }
          : {}),
      });
    }
    case "app-mockup": {
      if (!flags.design) {
        throw new CliError(
          "app-mockup requires --design <id>",
          ExitCode.Usage,
        );
      }
      const design = requireDesign(project, flags.design);
      const variantId = pickVariantId(design);
      return composeAppMockupBoard({
        title: design.title,
        designId: design.id,
        markSvg: renderDesignSvg(design, variantId),
        productName: design.title,
      });
    }
    default: {
      const exhaustive: never = boardId;
      return exhaustive;
    }
  }
}

async function renderProjectBoardSvg(
  project: MotifProject,
  boardId: string,
): Promise<string> {
  const board = getBoard(project, boardId);
  if (!board) {
    throw new CliError(`Board not found: ${boardId}`, ExitCode.DesignDiscovery, {
      boardId,
    });
  }

  try {
    const result = await renderBoard({
      board: board.definition,
      designs: designMap(project),
    });
    return result.svg;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Render, { boardId });
  }
}

function motifServiceConfigured(): boolean {
  const raw = process.env.MOTIF_SERVICE_URL;
  return raw !== undefined && raw.trim().length > 0;
}

export async function runBoard(
  flags: BoardFlags,
  options: { emit?: boolean } = {},
): Promise<BoardResult> {
  const emit = options.emit ?? true;

  if (motifServiceConfigured()) {
    const service = await fetchBoardSvgViaService(flags);
    const artifacts = await boardArtifactsFromSvg(service, flags.formats);
    let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;
    try {
      for (const artifact of artifacts) {
        if (artifact.format === "svg") {
          await writeArtifact(artifact.absolutePath, service.svg);
          continue;
        }
        pngRaster ??= rasterizeSvgToPng(service.svg, { pixelRatio: 1 });
        if (artifact.format === "png") {
          await writeArtifact(artifact.absolutePath, pngRaster.data);
          continue;
        }
        if (artifact.format === "webp" || artifact.format === "jpeg" || artifact.format === "avif") {
          const encoded = await encodePngToFormat(pngRaster.data, artifact.format);
          await writeArtifact(artifact.absolutePath, encoded.data);
        }
      }
    } catch (error) {
      if (error instanceof CliError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(
        `Failed to write board output: ${message}`,
        ExitCode.Render,
        { boardId: service.boardId },
      );
    }
    const result = toBoardResult(service.boardId, artifacts);
    if (emit) {
      if (flags.json) {
        writeJson({ ...result, service: true });
      } else {
        writeLine(`Board ${service.boardId}`);
        for (const artifact of artifacts) {
          writeLine(`  ${artifact.format}: ${artifact.path}`);
          writeLine(`    hash: ${artifact.hash}`);
        }
      }
      for (const artifact of artifacts) {
        writeDiagnostic(`wrote ${artifact.absolutePath}`);
      }
    }
    return result;
  }

  const project = await loadProjectCli(flags.root ?? process.cwd());
  const boardId = flags.boardId;

  let svg: string;
  try {
    if (isBuiltinBoardId(boardId)) {
      svg = synthesizeBuiltinSvg(project, boardId, flags);
    } else {
      svg = await renderProjectBoardSvg(project, boardId);
    }
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Render, { boardId });
  }

  let normalized;
  try {
    normalized = normalizeSvg(svg);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Render, { boardId });
  }

  const boardsOut = flags.out
    ? path.resolve(flags.out)
    : path.join(project.outputDir, "boards");

  const artifacts: BoardArtifactResult[] = [];
  let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;

  for (const format of flags.formats) {
    const absolutePath = path.join(boardsOut, `${boardId}.${format}`);
    try {
      if (format === "svg") {
        await writeArtifact(absolutePath, normalized.svg);
        const contentHash = hashContent(normalized.svg);
        artifacts.push({
          format,
          path: relativeOutputPath(project.root, absolutePath),
          absolutePath,
          width: normalized.width,
          height: normalized.height,
          hash: contentHash,
          sha256: contentHash,
        });
        continue;
      }

      pngRaster ??= rasterizeSvgToPng(normalized.svg, { pixelRatio: 1 });

      if (format === "png") {
        await writeArtifact(absolutePath, pngRaster.data);
        const contentHash = hashContent(pngRaster.data);
        artifacts.push({
          format,
          path: relativeOutputPath(project.root, absolutePath),
          absolutePath,
          width: pngRaster.width,
          height: pngRaster.height,
          hash: contentHash,
          sha256: contentHash,
        });
        continue;
      }

      if (format === "webp" || format === "jpeg" || format === "avif") {
        const encoded = await encodePngToFormat(pngRaster.data, format);
        await writeArtifact(absolutePath, encoded.data);
        const contentHash = hashContent(encoded.data);
        artifacts.push({
          format,
          path: relativeOutputPath(project.root, absolutePath),
          absolutePath,
          width: encoded.width,
          height: encoded.height,
          hash: contentHash,
          sha256: contentHash,
        });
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
        `Failed to write board output: ${message}`,
        ExitCode.Render,
        { boardId, path: absolutePath, format },
      );
    }
  }

  const result: BoardResult = {
    ok: true,
    boardId,
    artifacts,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Board ${boardId}`);
      for (const artifact of artifacts) {
        writeLine(`  ${artifact.format}: ${artifact.path}`);
        writeLine(`    hash: ${artifact.hash}`);
      }
    }
    for (const artifact of artifacts) {
      writeDiagnostic(`wrote ${artifact.absolutePath}`);
    }
  }

  return result;
}
