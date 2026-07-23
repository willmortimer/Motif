import path from "node:path";
import { glob } from "tinyglobby";

import { isBoardDefinition } from "./classify-exports.ts";
import { DEFAULT_BOARD_GLOBS } from "./constants.ts";
import { importModule } from "./import-module.ts";
import type { LoadedBoard } from "./types.ts";

async function loadBoardModule(
  absolutePath: string,
  relativePath: string,
): Promise<LoadedBoard> {
  const moduleNamespace = await importModule<Record<string, unknown>>(
    absolutePath,
  );
  const defaultExport = moduleNamespace.default;

  if (!isBoardDefinition(defaultExport)) {
    throw new Error(
      `Board module ${relativePath} must default-export a board definition.`,
    );
  }

  return {
    id: defaultExport.id,
    title: defaultExport.title,
    sourcePath: relativePath,
    definition: defaultExport,
  };
}

export async function discoverBoards(
  root: string,
  patterns: readonly string[],
): Promise<LoadedBoard[]> {
  const matches = await glob(patterns, {
    cwd: root,
    absolute: true,
    onlyFiles: true,
  });
  matches.sort();

  const boards: LoadedBoard[] = [];
  const seenIds = new Set<string>();

  for (const absolutePath of matches) {
    const relativePath = path.relative(root, absolutePath);
    const loaded = await loadBoardModule(absolutePath, relativePath);

    if (seenIds.has(loaded.id)) {
      throw new Error(
        `Duplicate board id "${loaded.id}" found at ${relativePath}.`,
      );
    }

    seenIds.add(loaded.id);
    boards.push(loaded);
  }

  return boards;
}

export function resolveBoardGlobs(
  patterns: readonly string[] | undefined,
): readonly string[] {
  return patterns?.length ? patterns : DEFAULT_BOARD_GLOBS;
}
