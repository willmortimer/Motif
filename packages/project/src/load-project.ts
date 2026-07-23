import path from "node:path";

import {
  DEFAULT_CACHE_DIR,
  DEFAULT_OUTPUT_DIR,
} from "./constants.ts";
import { discoverBoards, resolveBoardGlobs } from "./discover-boards.ts";
import { discoverDesigns, resolveDesignGlobs } from "./discover-designs.ts";
import { emptyConfig, loadConfigFile } from "./load-config.ts";
import { resolveProjectRoot } from "./resolve-root.ts";
import type {
  BoardSummary,
  DesignSummary,
  LoadedBoard,
  LoadedDesign,
  MotifProject,
  VariantSummary,
} from "./types.ts";

export async function loadProject(root?: string): Promise<MotifProject> {
  const { root: projectRoot, configPath } = await resolveProjectRoot(root);
  const config = configPath ? await loadConfigFile(configPath) : emptyConfig();

  const [designs, boards] = await Promise.all([
    discoverDesigns(projectRoot, resolveDesignGlobs(config.designs)),
    discoverBoards(projectRoot, resolveBoardGlobs(config.boards)),
  ]);

  const designMap = new Map<string, LoadedDesign>();
  for (const design of designs) {
    designMap.set(design.id, design);
  }

  const boardMap = new Map(
    boards.map((board) => [board.id, board] as const),
  );

  return {
    root: projectRoot,
    configPath,
    config,
    cacheDir: path.resolve(
      projectRoot,
      config.cache?.directory ?? DEFAULT_CACHE_DIR,
    ),
    outputDir: path.resolve(projectRoot, DEFAULT_OUTPUT_DIR),
    designs: designMap,
    boards: boardMap,
  };
}

export function listDesigns(project: MotifProject): DesignSummary[] {
  return [...project.designs.values()]
    .map((design) => ({
      id: design.id,
      title: design.title,
      sourcePath: design.sourcePath,
      variantCount: design.variants.length,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function listVariants(
  project: MotifProject,
  designId: string,
): VariantSummary[] {
  const design = project.designs.get(designId);
  if (!design) {
    return [];
  }

  return design.variants.map((variant) => ({
    id: variant.id,
    source: variant.source,
    ...(variant.title !== undefined ? { title: variant.title } : {}),
    ...(variant.group !== undefined ? { group: variant.group } : {}),
    ...(variant.tags !== undefined ? { tags: variant.tags } : {}),
    ...(variant.status !== undefined ? { status: variant.status } : {}),
    ...(variant.exportName !== undefined
      ? { exportName: variant.exportName }
      : {}),
    ...(variant.matrixId !== undefined ? { matrixId: variant.matrixId } : {}),
  }));
}

export function listBoards(project: MotifProject): BoardSummary[] {
  return [...project.boards.values()]
    .map((board) => ({
      id: board.id,
      title: board.title,
      sourcePath: board.sourcePath,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function getDesign(
  project: MotifProject,
  designId: string,
): LoadedDesign | undefined {
  return project.designs.get(designId);
}

export function getBoard(
  project: MotifProject,
  boardId: string,
): LoadedBoard | undefined {
  return project.boards.get(boardId);
}
