import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";
import {
  getDesign,
  type LoadedDesign,
  type LoadedVariant,
  type MotifProject,
} from "@motif/project";
import {
  exportAppIcon,
  exportMark,
  isExportRecipe,
  renderDesign,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { ExportFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { parseDesignSelector } from "../resolve-selector.ts";

export interface ExportArtifactResult {
  recipe: string;
  format: "svg" | "png";
  path: string;
  absolutePath: string;
  width: number;
  height: number;
  hash: string;
  sha256: string;
}

export interface ExportResult {
  ok: true;
  recipe: string;
  designId: string;
  variantId: string;
  artifacts: ExportArtifactResult[];
}

function requireDesign(
  project: MotifProject,
  designId: string,
): LoadedDesign {
  const design = getDesign(project, designId);
  if (!design) {
    throw new CliError(`Design not found: ${designId}`, ExitCode.DesignDiscovery, {
      designId,
    });
  }
  return design;
}

function resolveVariant(
  design: LoadedDesign,
  variantId: string | undefined,
): LoadedVariant | undefined {
  if (variantId === undefined) {
    return undefined;
  }

  const match = design.variants.find((variant) => variant.id === variantId);
  if (!match) {
    throw new CliError(
      `Variant not found: ${design.id}/${variantId}`,
      ExitCode.DesignDiscovery,
      { designId: design.id, variantId },
    );
  }
  return match;
}

function resolveSelector(flags: ExportFlags): {
  designId: string;
  variantId: string;
} {
  if (flags.selector !== undefined) {
    try {
      const parsed = parseDesignSelector(flags.selector);
      if (parsed.variantId === undefined) {
        throw new CliError(
          "export requires a design/variant selector (e.g. hello/Primary)",
          ExitCode.Usage,
        );
      }
      return { designId: parsed.designId, variantId: parsed.variantId };
    } catch (error) {
      if (error instanceof CliError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(message, ExitCode.Usage);
    }
  }

  if (flags.design === undefined || flags.variant === undefined) {
    throw new CliError(
      "export requires --selector <design/variant> or both --design and --variant",
      ExitCode.Usage,
    );
  }

  return { designId: flags.design, variantId: flags.variant };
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

export async function runExport(
  flags: ExportFlags,
  options: { emit?: boolean } = {},
): Promise<ExportResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());

  if (!isExportRecipe(flags.recipe)) {
    throw new CliError(
      `Unknown export recipe "${flags.recipe}". Expected mark or app-icon.`,
      ExitCode.Usage,
    );
  }

  const { designId, variantId } = resolveSelector(flags);
  const design = requireDesign(project, designId);
  const variant = resolveVariant(design, variantId);

  let rendered;
  try {
    rendered = renderDesign({
      design: design.definition,
      ...(variant?.args !== undefined ? { variantArgs: variant.args } : {}),
      request: {
        designId,
        variantId,
        ...(variant?.seed !== undefined ? { seed: variant.seed } : {}),
        ...(variant?.time !== undefined ? { time: variant.time } : {}),
        ...(variant?.frame !== undefined ? { frame: variant.frame } : {}),
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Render, {
      designId,
      variantId,
      recipe: flags.recipe,
    });
  }

  const outputRoot = path.join(project.outputDir, "export", designId, variantId);
  const pixelRatio = design.definition.canvas.pixelRatio ?? 1;
  const artifacts: ExportArtifactResult[] = [];
  const svg = requireRenderedSvg(rendered, { designId, variantId });

  try {
    if (flags.recipe === "mark") {
      const exported = exportMark({
        svg,
        includePng: true,
        pixelRatio,
      });

      const svgPath = path.join(outputRoot, "mark.svg");
      await writeArtifact(svgPath, exported.svg);
      artifacts.push({
        recipe: flags.recipe,
        format: "svg",
        path: relativeOutputPath(project.root, svgPath),
        absolutePath: svgPath,
        width: exported.width,
        height: exported.height,
        hash: exported.hash,
        sha256: exported.hash,
      });

      if (exported.png) {
        const pngPath = path.join(outputRoot, "mark.png");
        await writeArtifact(pngPath, exported.png.data);
        const pngHash = hashContent(exported.png.data);
        artifacts.push({
          recipe: flags.recipe,
          format: "png",
          path: relativeOutputPath(project.root, pngPath),
          absolutePath: pngPath,
          width: exported.png.width,
          height: exported.png.height,
          hash: pngHash,
          sha256: pngHash,
        });
      }
    } else {
      const exported = exportAppIcon({
        svg,
        canvas: design.definition.canvas,
        includePng: true,
        pixelRatio,
      });

      const svgPath = path.join(outputRoot, "app-icon.svg");
      await writeArtifact(svgPath, exported.svg);
      artifacts.push({
        recipe: flags.recipe,
        format: "svg",
        path: relativeOutputPath(project.root, svgPath),
        absolutePath: svgPath,
        width: exported.width,
        height: exported.height,
        hash: exported.hash,
        sha256: exported.hash,
      });

      if (exported.png) {
        const pngPath = path.join(outputRoot, "app-icon.png");
        await writeArtifact(pngPath, exported.png.data);
        const pngHash = hashContent(exported.png.data);
        artifacts.push({
          recipe: flags.recipe,
          format: "png",
          path: relativeOutputPath(project.root, pngPath),
          absolutePath: pngPath,
          width: exported.png.width,
          height: exported.png.height,
          hash: pngHash,
          sha256: pngHash,
        });
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(
      `Failed to export ${flags.recipe}: ${message}`,
      ExitCode.Export,
      { designId, variantId, recipe: flags.recipe },
    );
  }

  const result: ExportResult = {
    ok: true,
    recipe: flags.recipe,
    designId,
    variantId,
    artifacts,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Exported ${flags.recipe} for ${designId}/${variantId}`);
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
