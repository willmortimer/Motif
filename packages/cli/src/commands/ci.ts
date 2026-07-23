import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { listDesigns, listVariants } from "@motif/project";

import { loadProjectCli } from "../load-project-cli.ts";
import type { CiFlags } from "../parse-argv.ts";
import { writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { runBoard } from "./board.ts";
import { buildBoardGraph } from "./graph.ts";
import { runValidate } from "./validate.ts";

export interface CiAnnotation {
  /** GitHub-compatible annotation level. */
  level: "notice" | "warning" | "failure";
  selector: string;
  message: string;
}

export interface CiBundleResult {
  ok: boolean;
  outputDir: string;
  validation: Array<{ selector: string; ok: boolean }>;
  /** Candidate / failure annotations for PR review bots. */
  annotations: CiAnnotation[];
  boards: string[];
  graphNodes: number;
  graphEdges: number;
  summaryPath: string;
}

export async function runCi(
  flags: CiFlags,
  options: { emit?: boolean } = {},
): Promise<CiBundleResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const stamp = new Date().toISOString().replaceAll(":", "-");
  const outputDir = path.join(project.root, ".motif", "ci", stamp);
  await mkdir(outputDir, { recursive: true });

  const validation: Array<{ selector: string; ok: boolean }> = [];
  for (const design of listDesigns(project)) {
    for (const variant of listVariants(project, design.id)) {
      const selector = `${design.id}/${variant.id}`;
      try {
        const result = await runValidate(
          {
            json: true,
            root: project.root,
            selector,
          },
          { emit: false },
        );
        validation.push({ selector, ok: result.ok });
      } catch {
        validation.push({ selector, ok: false });
      }
    }
  }

  const boards: string[] = [];
  const firstDesign = listDesigns(project)[0]?.id;
  if (firstDesign) {
    for (const boardId of ["brand-theme", "contact-sheet", "safe-area", "app-mockup"] as const) {
      try {
        const result = await runBoard(
          {
            json: true,
            root: project.root,
            boardId,
            design: firstDesign,
            designs: undefined,
            formats: ["svg"],
            out: path.join(outputDir, "boards"),
          },
          { emit: false },
        );
        boards.push(result.boardId);
      } catch {
        // Optional boards may fail without suitable designs.
      }
    }
  }

  const graph = buildBoardGraph(project);
  const annotations: CiAnnotation[] = validation
    .filter((entry) => !entry.ok)
    .map((entry) => ({
      level: "failure" as const,
      selector: entry.selector,
      message: `Motif validation failed for ${entry.selector}`,
    }));

  // Surface featured/candidate inventory as notice annotations for PR bots.
  for (const design of listDesigns(project)) {
    for (const variant of listVariants(project, design.id)) {
      if (variant.status === "candidate" || variant.status === "featured") {
        annotations.push({
          level: "notice",
          selector: `${design.id}/${variant.id}`,
          message: `Motif ${variant.status}: ${design.id}/${variant.id}`,
        });
      }
    }
  }

  const summary = {
    ok: validation.every((entry) => entry.ok),
    createdAt: new Date().toISOString(),
    projectRoot: project.root,
    validation,
    annotations,
    boards,
    graph,
  };
  const summaryPath = path.join(outputDir, "summary.json");
  await writeFile(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  await writeFile(
    path.join(outputDir, "graph.json"),
    `${JSON.stringify(graph, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    path.join(outputDir, "annotations.json"),
    `${JSON.stringify(annotations, null, 2)}\n`,
    "utf8",
  );

  const result: CiBundleResult = {
    ok: summary.ok,
    outputDir: path.relative(project.root, outputDir).split(path.sep).join("/"),
    validation,
    annotations,
    boards,
    graphNodes: graph.nodes.length,
    graphEdges: graph.edges.length,
    summaryPath: path.relative(project.root, summaryPath).split(path.sep).join("/"),
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`CI bundle ${result.ok ? "ok" : "failed"}`);
      writeLine(`  dir: ${result.outputDir}`);
      writeLine(`  validations: ${validation.length}`);
      writeLine(`  boards: ${boards.length}`);
    }
    writeDiagnostic(`wrote ${summaryPath}`);
  }

  return result;
}
