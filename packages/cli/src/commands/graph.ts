import { listBoards, listDesigns, type MotifProject } from "@motif/project";
import { BUILTIN_BOARD_IDS } from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { GlobalFlags } from "../parse-argv.ts";
import { writeJson, writeLine } from "../protocol.ts";

export interface GraphNode {
  id: string;
  kind: "design" | "board" | "builtin-board";
  title: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  relation: "depends-on";
}

export interface GraphResult {
  ok: true;
  projectRoot: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

function builtinEdges(designIds: readonly string[]): GraphEdge[] {
  const edges: GraphEdge[] = [];
  for (const boardId of BUILTIN_BOARD_IDS) {
    // Built-ins typically consume one or more designs via CLI flags / query.
    for (const designId of designIds) {
      if (
        boardId === "brand-theme" ||
        boardId === "contact-sheet" ||
        boardId === "safe-area" ||
        boardId === "app-mockup"
      ) {
        edges.push({
          from: `board:${boardId}`,
          to: `design:${designId}`,
          relation: "depends-on",
        });
      }
    }
    if (boardId === "identity-comparison" && designIds.length >= 2) {
      for (const designId of designIds) {
        edges.push({
          from: `board:${boardId}`,
          to: `design:${designId}`,
          relation: "depends-on",
        });
      }
    }
  }
  return edges;
}

export function buildBoardGraph(project: MotifProject): GraphResult {
  const designs = listDesigns(project);
  const boards = listBoards(project);
  const nodes: GraphNode[] = [
    ...designs.map((design) => ({
      id: `design:${design.id}`,
      kind: "design" as const,
      title: design.title,
    })),
    ...BUILTIN_BOARD_IDS.map((id) => ({
      id: `board:${id}`,
      kind: "builtin-board" as const,
      title: id,
    })),
    ...boards.map((board) => ({
      id: `board:${board.id}`,
      kind: "board" as const,
      title: board.title,
    })),
  ];

  const edges: GraphEdge[] = [
    ...builtinEdges(designs.map((design) => design.id)),
  ];

  for (const board of boards) {
    const loaded = project.boards.get(board.id);
    const deps = loaded?.definition.dependencies ?? [];
    for (const designId of deps) {
      edges.push({
        from: `board:${board.id}`,
        to: `design:${designId}`,
        relation: "depends-on",
      });
    }
  }

  return {
    ok: true,
    projectRoot: project.root,
    nodes,
    edges,
  };
}

export async function runGraph(
  flags: GlobalFlags,
  options: { emit?: boolean } = {},
): Promise<GraphResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const result = buildBoardGraph(project);

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Graph nodes: ${result.nodes.length}`);
      writeLine(`Graph edges: ${result.edges.length}`);
      for (const edge of result.edges) {
        writeLine(`  ${edge.from} -> ${edge.to}`);
      }
    }
  }

  return result;
}

void ExitCode;
