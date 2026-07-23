import { parseSelector } from "@motif/core";
import {
  listBoards,
  listDesigns,
  resolveSelector,
  type MotifProject,
} from "@motif/project";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { ListFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";

export interface ListResult {
  ok: true;
  projectRoot: string;
  designs: Array<{
    id: string;
    title: string;
    file: string;
    variants: number;
  }>;
  boards: Array<{
    id: string;
    title: string;
    file: string;
  }>;
  matches?: Array<{
    designId: string;
    variantId: string;
  }>;
}

function filterSelector(
  flags: Pick<ListFlags, "tag" | "status">,
): string | undefined {
  if (flags.tag !== undefined && flags.status !== undefined) {
    throw new CliError(
      "list accepts either --tag or --status, not both",
      ExitCode.Usage,
    );
  }
  if (flags.tag !== undefined) {
    return `tag:${flags.tag}`;
  }
  if (flags.status !== undefined) {
    return `status:${flags.status}`;
  }
  return undefined;
}

export function buildListResult(
  project: MotifProject,
  flags: Pick<ListFlags, "tag" | "status"> = {
    tag: undefined,
    status: undefined,
  },
): ListResult {
  const selector = filterSelector(flags);

  if (selector === undefined) {
    return {
      ok: true,
      projectRoot: project.root,
      designs: listDesigns(project).map((design) => ({
        id: design.id,
        title: design.title,
        file: design.sourcePath,
        variants: design.variantCount,
      })),
      boards: listBoards(project).map((board) => ({
        id: board.id,
        title: board.title,
        file: board.sourcePath,
      })),
    };
  }

  // Validate tag:/status: grammar before resolving.
  try {
    parseSelector(selector);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  const matches = resolveSelector(project, selector).matches;
  const designsById = new Map<
    string,
    { id: string; title: string; file: string; variants: number }
  >();

  for (const match of matches) {
    const existing = designsById.get(match.designId);
    if (existing) {
      existing.variants += 1;
      continue;
    }
    designsById.set(match.designId, {
      id: match.design.id,
      title: match.design.title,
      file: match.design.sourcePath,
      variants: 1,
    });
  }

  return {
    ok: true,
    projectRoot: project.root,
    designs: [...designsById.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    ),
    boards: [],
    matches: matches.map((match) => ({
      designId: match.designId,
      variantId: match.variantId,
    })),
  };
}

export async function runList(
  flags: ListFlags,
  options: { emit?: boolean } = {},
): Promise<ListResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const result = buildListResult(project, flags);

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Project: ${result.projectRoot}`);
      writeLine("Designs:");
      for (const design of result.designs) {
        writeLine(
          `  ${design.id}  (${design.variants} variant${design.variants === 1 ? "" : "s"})  ${design.file}`,
        );
      }
      if (result.matches !== undefined) {
        writeLine("Matches:");
        for (const match of result.matches) {
          writeLine(`  ${match.designId}/${match.variantId}`);
        }
      }
      if (result.boards.length > 0) {
        writeLine("Boards:");
        for (const board of result.boards) {
          writeLine(`  ${board.id}  ${board.file}`);
        }
      }
    }
  }

  return result;
}
