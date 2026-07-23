import { expandMatrix, type VariantDefinition } from "@motif/core";
import path from "node:path";
import { glob } from "tinyglobby";

import {
  isDesignDefinition,
  isVariantDefinition,
  isVariantMatrixDefinition,
} from "./classify-exports.ts";
import { DEFAULT_DESIGN_GLOBS } from "./constants.ts";
import { getNamedExports, importModule } from "./import-module.ts";
import {
  designIdFromSvgPath,
  synthesizeSvgDesign,
} from "./synthesize-svg-design.ts";
import type { LoadedDesign, LoadedVariant } from "./types.ts";

function toLoadedVariant(
  exportName: string,
  variant: VariantDefinition,
): LoadedVariant {
  return {
    id: variant.id ?? exportName,
    source: "export",
    exportName,
    ...(variant.title !== undefined ? { title: variant.title } : {}),
    ...(variant.group !== undefined ? { group: variant.group } : {}),
    ...(variant.tags !== undefined ? { tags: variant.tags } : {}),
    ...(variant.status !== undefined ? { status: variant.status } : {}),
    ...(variant.args !== undefined ? { args: variant.args } : {}),
    ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
    ...(variant.time !== undefined ? { time: variant.time } : {}),
    ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
  };
}

async function loadDesignModule(
  absolutePath: string,
  relativePath: string,
): Promise<LoadedDesign> {
  const moduleNamespace = await importModule<Record<string, unknown>>(
    absolutePath,
  );
  const defaultExport = moduleNamespace.default;

  if (!isDesignDefinition(defaultExport)) {
    throw new Error(
      `Design module ${relativePath} must default-export a design definition.`,
    );
  }

  const variants: LoadedVariant[] = [];
  const matrices = [];

  for (const [exportName, value] of getNamedExports(moduleNamespace)) {
    if (isVariantMatrixDefinition(value)) {
      matrices.push(value);
      for (const expanded of expandMatrix(value)) {
        variants.push({
          id: expanded.id,
          source: "matrix",
          matrixId: value.id,
          args: expanded.args,
          ...(expanded.title !== undefined ? { title: expanded.title } : {}),
          ...(expanded.group !== undefined ? { group: expanded.group } : {}),
          ...(expanded.tags !== undefined ? { tags: expanded.tags } : {}),
          ...(expanded.status !== undefined ? { status: expanded.status } : {}),
        });
      }
      continue;
    }

    if (isVariantDefinition(value)) {
      variants.push(toLoadedVariant(exportName, value));
    }
  }

  return {
    id: defaultExport.id,
    title: defaultExport.title,
    sourcePath: relativePath,
    definition: defaultExport,
    variants,
    matrices,
  };
}

function loadSvgDesign(absolutePath: string, relativePath: string): LoadedDesign {
  const definition = synthesizeSvgDesign(relativePath, absolutePath);

  return {
    id: definition.id,
    title: definition.title,
    sourcePath: relativePath,
    definition,
    variants: [],
    matrices: [],
  };
}

export async function discoverDesigns(
  root: string,
  patterns: readonly string[],
): Promise<LoadedDesign[]> {
  const matches = await glob(patterns, {
    cwd: root,
    absolute: true,
    onlyFiles: true,
  });
  matches.sort();

  const designs: LoadedDesign[] = [];
  const seenIds = new Set<string>();

  for (const absolutePath of matches) {
    const relativePath = path.relative(root, absolutePath);
    const ext = path.extname(absolutePath).toLowerCase();

    const loaded =
      ext === ".svg"
        ? loadSvgDesign(absolutePath, relativePath)
        : await loadDesignModule(absolutePath, relativePath);

    if (seenIds.has(loaded.id)) {
      throw new Error(
        `Duplicate design id "${loaded.id}" found at ${relativePath}.`,
      );
    }

    seenIds.add(loaded.id);
    designs.push(loaded);
  }

  return designs;
}

export function resolveDesignGlobs(
  patterns: readonly string[] | undefined,
): readonly string[] {
  return patterns?.length ? patterns : DEFAULT_DESIGN_GLOBS;
}

export { designIdFromSvgPath };
