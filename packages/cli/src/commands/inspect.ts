import { parseSelector } from "@motif/core";
import {
  getDesign,
  listVariants,
  type LoadedDesign,
  type MotifProject,
} from "@motif/project";
import {
  inspectSvg,
  optimizeSvg,
  renderDesign,
  type SvgInspection,
} from "@motif/renderer";

import { adapterToId } from "../adapter-id.ts";
import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { InspectFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";
import { requireSingleSelectorMatch } from "../resolve-selector.ts";

export interface InspectResult {
  ok: true;
  designId: string;
  variantId?: string;
  title: string;
  adapter: string;
  file: string;
  canvas: {
    width: number;
    height: number;
    pixelRatio?: number;
    background?: string | "transparent";
    viewBox?: [number, number, number, number];
  };
  args?: Record<string, unknown>;
  seed?: number;
  time?: number;
  frame?: number;
  fonts?: Array<{ family: string; source: string }>;
  artifact?: SvgInspection;
  variants: Array<{
    id: string;
    title?: string;
    group?: string;
    tags?: readonly string[];
    status?: string;
    source: "export" | "matrix";
  }>;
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

function projectFonts(
  project: MotifProject,
): Array<{ family: string; source: string }> | undefined {
  const fonts = project.config.fonts;
  if (!fonts || fonts.length === 0) {
    return undefined;
  }
  return fonts.map((font) => ({
    family: font.family,
    source: font.source,
  }));
}

function buildDesignInspectResult(
  project: MotifProject,
  designId: string,
  variantId: string | undefined,
  schema: boolean,
): InspectResult {
  const design = requireDesign(project, designId);
  const variants = listVariants(project, designId);

  let matchedVariant =
    variantId === undefined
      ? undefined
      : design.variants.find((variant) => variant.id === variantId);

  if (variantId !== undefined && !matchedVariant) {
    throw new CliError(
      `Variant not found: ${designId}/${variantId}`,
      ExitCode.DesignDiscovery,
      { designId, variantId },
    );
  }

  const canvas = design.definition.canvas;
  const fonts = projectFonts(project);
  const result: InspectResult = {
    ok: true,
    designId: design.id,
    title: design.title,
    adapter: adapterToId(design.definition.adapter),
    file: design.sourcePath,
    canvas: {
      width: canvas.width,
      height: canvas.height,
      ...(canvas.pixelRatio !== undefined
        ? { pixelRatio: canvas.pixelRatio }
        : {}),
      ...(canvas.background !== undefined
        ? { background: canvas.background }
        : {}),
      ...(canvas.viewBox !== undefined ? { viewBox: canvas.viewBox } : {}),
    },
    ...(fonts !== undefined ? { fonts } : {}),
    variants: variants.map((variant) => ({
      id: variant.id,
      source: variant.source,
      ...(variant.title !== undefined ? { title: variant.title } : {}),
      ...(variant.group !== undefined ? { group: variant.group } : {}),
      ...(variant.tags !== undefined ? { tags: variant.tags } : {}),
      ...(variant.status !== undefined ? { status: variant.status } : {}),
    })),
  };

  if (variantId !== undefined) {
    result.variantId = variantId;
  }

  if (schema) {
    result.args = design.definition.args;
  }

  if (matchedVariant) {
    if (matchedVariant.seed !== undefined) {
      result.seed = matchedVariant.seed;
    }
    if (matchedVariant.time !== undefined) {
      result.time = matchedVariant.time;
    }
    if (matchedVariant.frame !== undefined) {
      result.frame = matchedVariant.frame;
    }

    try {
      const rendered = renderDesign({
        design: design.definition,
        ...(matchedVariant.args !== undefined
          ? { variantArgs: matchedVariant.args }
          : {}),
        request: {
          designId,
          variantId: matchedVariant.id,
          ...(matchedVariant.seed !== undefined
            ? { seed: matchedVariant.seed }
            : {}),
          ...(matchedVariant.time !== undefined
            ? { time: matchedVariant.time }
            : {}),
          ...(matchedVariant.frame !== undefined
            ? { frame: matchedVariant.frame }
            : {}),
        },
      });
      if (rendered.svg) {
        result.artifact = inspectSvg(optimizeSvg(rendered.svg, { mode: "editable" }));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(message, ExitCode.Render, {
        designId,
        variantId: matchedVariant.id,
      });
    }
  }

  return result;
}

export function buildInspectResult(
  project: MotifProject,
  selector: string,
  schema: boolean,
): InspectResult {
  let parsed;
  try {
    parsed = parseSelector(selector);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  if (parsed.kind === "design") {
    return buildDesignInspectResult(
      project,
      parsed.designId,
      parsed.variantId,
      schema,
    );
  }

  const match = requireSingleSelectorMatch(project, selector);
  return buildDesignInspectResult(
    project,
    match.designId,
    match.variantId,
    schema,
  );
}

export async function runInspect(
  flags: InspectFlags,
  options: { emit?: boolean } = {},
): Promise<InspectResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const result = buildInspectResult(project, flags.selector, flags.schema);

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(
        `${result.designId}${result.variantId ? `/${result.variantId}` : ""}`,
      );
      writeLine(`  title: ${result.title}`);
      writeLine(`  adapter: ${result.adapter}`);
      writeLine(`  file: ${result.file}`);
      writeLine(
        `  canvas: ${result.canvas.width}×${result.canvas.height}`,
      );
      writeLine(`  variants: ${result.variants.length}`);
      if (result.artifact) {
        writeLine(
          `  colors: ${result.artifact.colors.length} · paths: ${result.artifact.elementCounts.path}`,
        );
      }
      if (flags.schema && result.args) {
        writeLine(`  args: ${JSON.stringify(result.args)}`);
      }
    }
  }

  return result;
}
