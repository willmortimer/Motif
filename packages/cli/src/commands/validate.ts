import {
  getDesign,
  type LoadedDesign,
  type LoadedVariant,
  type MotifProject,
} from "@motif/project";
import { renderDesign, validateArtifact } from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { ValidateFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { parseDesignSelector } from "../resolve-selector.ts";

export interface ValidateResult {
  ok: boolean;
  designId: string;
  variantId: string;
  issues: Array<{
    code: string;
    severity: "error" | "warning";
    message: string;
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

function parseSelectorInput(selector: string): {
  designId: string;
  variantId?: string;
} {
  return parseDesignSelector(selector);
}

export async function runValidate(
  flags: ValidateFlags,
  options: { emit?: boolean } = {},
): Promise<ValidateResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());

  const { designId, variantId } = parseSelectorInput(flags.selector);
  if (variantId === undefined) {
    throw new CliError(
      "validate requires a design/variant selector (e.g. hello/Primary)",
      ExitCode.Usage,
    );
  }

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
    });
  }

  const validation = validateArtifact({
    svg: requireRenderedSvg(rendered, { designId, variantId }),
    width: rendered.artifact.width,
    height: rendered.artifact.height,
  });

  const result: ValidateResult = {
    ok: validation.ok,
    designId,
    variantId,
    issues: validation.issues,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(
        validation.ok
          ? `Valid ${designId}/${variantId}`
          : `Invalid ${designId}/${variantId}`,
      );
      for (const issue of validation.issues) {
        writeLine(`  [${issue.severity}] ${issue.code}: ${issue.message}`);
      }
    }
  }

  if (!validation.ok) {
    throw new CliError(
      `Validation failed for ${designId}/${variantId}`,
      ExitCode.Validation,
      { designId, variantId, issues: validation.issues },
      { stdoutEmitted: emit && flags.json },
    );
  }

  return result;
}
