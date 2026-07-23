import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";
import {
  getDesign,
  type LoadedDesign,
  type LoadedVariant,
  type MotifProject,
} from "@motif/project";
import {
  buildRecipeBundle,
  isExportRecipe,
  renderDesign,
  type ExportFile,
  type ExportRecipe,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { ExportFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { parseDesignSelector } from "../resolve-selector.ts";

const RECIPE_HELP =
  "mark, app-icon, favicon, ios-app-icon, android-icon, macos-icon, social-card";

export interface ExportArtifactResult {
  recipe: string;
  format: string;
  path: string;
  absolutePath: string;
  width?: number;
  height?: number;
  hash: string;
  sha256: string;
}

export interface ExportResult {
  ok: true;
  recipe: string;
  designId: string;
  variantId: string;
  outputDir: string;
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

/**
 * Write all recipe files into a staging directory, then rename into place.
 */
async function writeBundleAtomically(
  project: MotifProject,
  finalDir: string,
  files: readonly ExportFile[],
): Promise<void> {
  const tmpRoot = path.join(project.root, ".motif", "tmp");
  await mkdir(tmpRoot, { recursive: true });
  const staging = path.join(
    tmpRoot,
    `export-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  await mkdir(staging, { recursive: true });

  try {
    for (const file of files) {
      await writeArtifact(path.join(staging, file.relativePath), file.data);
    }
    await mkdir(path.dirname(finalDir), { recursive: true });
    await rm(finalDir, { recursive: true, force: true });
    await rename(staging, finalDir);
  } catch (error) {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}

export async function runExport(
  flags: ExportFlags,
  options: { emit?: boolean } = {},
): Promise<ExportResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());

  if (!isExportRecipe(flags.recipe)) {
    throw new CliError(
      `Unknown export recipe "${flags.recipe}". Expected ${RECIPE_HELP}.`,
      ExitCode.Usage,
    );
  }

  const recipe = flags.recipe;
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
      recipe,
    });
  }

  const svg = requireRenderedSvg(rendered, { designId, variantId });
  const outputDir = path.join(
    project.outputDir,
    "export",
    designId,
    variantId,
    recipe,
  );

  let bundle;
  try {
    bundle = buildRecipeBundle(recipe, {
      svg,
      designId,
      variantId,
      canvas: design.definition.canvas,
      name: design.title,
    });
    await writeBundleAtomically(project, outputDir, bundle.files);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(
      `Failed to export ${recipe}: ${message}`,
      ExitCode.Export,
      { designId, variantId, recipe },
    );
  }

  const artifacts: ExportArtifactResult[] = bundle.files.map((file) => {
    const absolutePath = path.join(outputDir, file.relativePath);
    const hash = hashContent(file.data);
    return {
      recipe,
      format: file.format,
      path: relativeOutputPath(project.root, absolutePath),
      absolutePath,
      hash,
      sha256: hash,
      ...(file.width !== undefined ? { width: file.width } : {}),
      ...(file.height !== undefined ? { height: file.height } : {}),
    };
  });

  const result: ExportResult = {
    ok: true,
    recipe,
    designId,
    variantId,
    outputDir: relativeOutputPath(project.root, outputDir),
    artifacts,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Exported ${recipe} for ${designId}/${variantId}`);
      writeLine(`  dir: ${result.outputDir}`);
      for (const artifact of artifacts) {
        writeLine(`  ${artifact.format}: ${artifact.path}`);
      }
    }

    for (const artifact of artifacts) {
      writeDiagnostic(`wrote ${artifact.absolutePath}`);
    }
  }

  return result;
}

// Ensure ExportRecipe stays referenced for callers/tests.
export type { ExportRecipe };
