import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  listDesigns,
  listVariants,
  type MotifProject,
} from "@motif/project";
import { renderDesign } from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { BaselineFlags } from "../parse-argv.ts";
import { writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";

export interface BaselineResult {
  ok: true;
  action: "update" | "status";
  baselineDir: string;
  updated: string[];
  missing: string[];
}

export function baselineRoot(project: MotifProject): string {
  return path.join(project.root, ".motif", "baseline");
}

export function baselineSvgPath(
  project: MotifProject,
  designId: string,
  variantId: string,
): string {
  return path.join(baselineRoot(project), designId, `${variantId}.svg`);
}

export async function runBaseline(
  flags: BaselineFlags,
  options: { emit?: boolean } = {},
): Promise<BaselineResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const dir = baselineRoot(project);
  const updated: string[] = [];
  const missing: string[] = [];

  if (flags.action === "update") {
    for (const designSummary of listDesigns(project)) {
      const design = project.designs.get(designSummary.id);
      if (!design) {
        continue;
      }
      for (const variant of design.variants) {
        const rendered = renderDesign({
          design: design.definition,
          ...(variant.args !== undefined ? { variantArgs: variant.args } : {}),
          request: {
            designId: design.id,
            variantId: variant.id,
            ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
            ...(variant.time !== undefined ? { time: variant.time } : {}),
            ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
          },
        });
        const svg = requireRenderedSvg(rendered, {
          designId: design.id,
          variantId: variant.id,
        });
        const target = baselineSvgPath(project, design.id, variant.id);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, svg, "utf8");
        updated.push(`${design.id}/${variant.id}`);
      }
    }
  } else {
    for (const designSummary of listDesigns(project)) {
      for (const variant of listVariants(project, designSummary.id)) {
        const target = baselineSvgPath(project, designSummary.id, variant.id);
        try {
          await readFile(target);
        } catch {
          missing.push(`${designSummary.id}/${variant.id}`);
        }
      }
    }
  }

  const result: BaselineResult = {
    ok: true,
    action: flags.action,
    baselineDir: path.relative(project.root, dir).split(path.sep).join("/"),
    updated,
    missing,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Baseline ${flags.action}`);
      writeLine(`  dir: ${result.baselineDir}`);
      if (flags.action === "update") {
        writeLine(`  updated: ${updated.length}`);
      } else {
        writeLine(`  missing: ${missing.length}`);
      }
    }
    for (const selector of updated) {
      writeDiagnostic(`baseline updated ${selector}`);
    }
  }

  return result;
}

void ExitCode;
