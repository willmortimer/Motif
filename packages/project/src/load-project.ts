import path from "node:path";

import {
  DEFAULT_CACHE_DIR,
  DEFAULT_OUTPUT_DIR,
} from "./constants.ts";
import { discoverBoards, resolveBoardGlobs } from "./discover-boards.ts";
import { discoverDesigns, resolveDesignGlobs } from "./discover-designs.ts";
import {
  discoverIdentities,
  resolveIdentityGlobs,
} from "./discover-identities.ts";
import { emptyConfig, loadConfigFile } from "./load-config.ts";
import { resolveProjectRoot } from "./resolve-root.ts";
import type {
  BoardSummary,
  DesignSummary,
  IdentitySummary,
  LoadedBoard,
  LoadedDesign,
  LoadedIdentity,
  MotifProject,
  VariantSummary,
} from "./types.ts";

export async function loadProject(root?: string): Promise<MotifProject> {
  const { root: projectRoot, configPath } = await resolveProjectRoot(root);
  const config = configPath ? await loadConfigFile(configPath) : emptyConfig();

  const [designs, boards, identities] = await Promise.all([
    discoverDesigns(projectRoot, resolveDesignGlobs(config.designs)),
    discoverBoards(projectRoot, resolveBoardGlobs(config.boards)),
    discoverIdentities(projectRoot, resolveIdentityGlobs(config.identities)),
  ]);

  const designMap = new Map<string, LoadedDesign>();
  for (const design of designs) {
    designMap.set(design.id, design);
  }

  const boardMap = new Map(
    boards.map((board) => [board.id, board] as const),
  );

  const identityMap = new Map<string, LoadedIdentity>(
    identities.map((identity) => [identity.id, identity] as const),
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
    identities: identityMap,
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

export function listIdentities(project: MotifProject): IdentitySummary[] {
  return [...project.identities.values()]
    .map((identity) => ({
      id: identity.id,
      title: identity.title,
      sourcePath: identity.sourcePath,
    }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

export function getIdentity(
  project: MotifProject,
  identityId: string,
): LoadedIdentity | undefined {
  return project.identities.get(identityId);
}
