import {
  listBoards,
  listDesigns,
  loadProject,
  resolveSelector,
  type MotifProject,
} from "@motif/project";

export interface ListDesignsArgs {
  root?: string;
  tag?: string;
  status?: string;
}

export interface ListDesignsResult {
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

export async function listDesignsViaProject(
  args: ListDesignsArgs = {},
): Promise<ListDesignsResult> {
  const project = await loadProject(args.root);
  return buildListResult(project, args);
}

function buildListResult(
  project: MotifProject,
  args: Pick<ListDesignsArgs, "tag" | "status">,
): ListDesignsResult {
  if (args.tag !== undefined && args.status !== undefined) {
    throw new Error("list_designs accepts either tag or status, not both");
  }

  const selector =
    args.tag !== undefined
      ? `tag:${args.tag}`
      : args.status !== undefined
        ? `status:${args.status}`
        : undefined;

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
