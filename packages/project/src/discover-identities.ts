import path from "node:path";
import { glob } from "tinyglobby";

import { isIdentityDefinition } from "@motif/identity";

import { DEFAULT_IDENTITY_GLOBS } from "./constants.ts";
import { importModule } from "./import-module.ts";
import type { LoadedIdentity } from "./types.ts";

async function loadIdentityModule(
  absolutePath: string,
  relativePath: string,
): Promise<LoadedIdentity> {
  const moduleNamespace = await importModule<Record<string, unknown>>(
    absolutePath,
  );
  const defaultExport = moduleNamespace.default;

  if (!isIdentityDefinition(defaultExport)) {
    throw new Error(
      `Identity module ${relativePath} must default-export an identity definition.`,
    );
  }

  return {
    id: defaultExport.id,
    title: defaultExport.title,
    sourcePath: relativePath,
    definition: defaultExport,
  };
}

export async function discoverIdentities(
  root: string,
  patterns?: readonly string[],
): Promise<LoadedIdentity[]> {
  const resolved = patterns?.length ? patterns : DEFAULT_IDENTITY_GLOBS;
  const matches = await glob(resolved, {
    cwd: root,
    absolute: true,
    onlyFiles: true,
  });
  matches.sort();

  const identities: LoadedIdentity[] = [];
  const seenIds = new Set<string>();

  for (const absolutePath of matches) {
    const relativePath = path.relative(root, absolutePath);
    const loaded = await loadIdentityModule(absolutePath, relativePath);

    if (seenIds.has(loaded.id)) {
      throw new Error(
        `Duplicate identity id "${loaded.id}" found at ${relativePath}.`,
      );
    }

    seenIds.add(loaded.id);
    identities.push(loaded);
  }

  return identities;
}

export function resolveIdentityGlobs(
  patterns: readonly string[] | undefined,
): readonly string[] {
  return patterns?.length ? patterns : DEFAULT_IDENTITY_GLOBS;
}