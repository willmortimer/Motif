import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  createCache,
  makeRenderCacheKey,
  type MotifCache,
  type RenderCacheKeyInput,
} from "@motif/cache";
import { resolveArgs } from "@motif/core";
import type { LoadedDesign, LoadedVariant, MotifProject } from "@motif/project";
import { resolveAdapterId } from "@motif/renderer";

import type { RenderFormat } from "./parse-argv.ts";
import { formatRenderCachePackageVersions } from "./resolve-motif-versions.ts";

export type RenderCacheStatus = "hit" | "miss";

export interface RenderCacheContext {
  cache: MotifCache;
  sourceContent: Buffer;
  adapterId: string;
  packageVersions: string;
  canvas: RenderCacheKeyInput["canvas"];
}

function canvasForCacheKey(
  canvas: LoadedDesign["definition"]["canvas"],
): RenderCacheKeyInput["canvas"] {
  const result: RenderCacheKeyInput["canvas"] = {
    width: canvas.width,
    height: canvas.height,
  };
  if (canvas.pixelRatio !== undefined) {
    result.pixelRatio = canvas.pixelRatio;
  }
  if (canvas.background !== undefined) {
    result.background = canvas.background;
  }
  if (canvas.viewBox !== undefined) {
    result.viewBox = canvas.viewBox;
  }
  return result;
}

function resolveDesignSourcePath(
  project: MotifProject,
  design: LoadedDesign,
): string {
  return path.isAbsolute(design.sourcePath)
    ? design.sourcePath
    : path.resolve(project.root, design.sourcePath);
}

export async function createRenderCacheContext(
  project: MotifProject,
  design: LoadedDesign,
): Promise<RenderCacheContext> {
  const absoluteSourcePath = resolveDesignSourcePath(project, design);
  return {
    cache: createCache(project.cacheDir),
    sourceContent: await readFile(absoluteSourcePath),
    adapterId: resolveAdapterId(design.definition.adapter),
    packageVersions: formatRenderCachePackageVersions(),
    canvas: canvasForCacheKey(design.definition.canvas),
  };
}

export function makeVariantRenderCacheKey(
  ctx: RenderCacheContext,
  design: LoadedDesign,
  options: {
    args?: Record<string, unknown>;
    seed?: number;
    time?: number;
    frame?: number;
    format: string;
  },
): string {
  return makeRenderCacheKey({
    sourceContent: ctx.sourceContent,
    adapterId: ctx.adapterId,
    resolvedArgs: resolveArgs(design.definition, options.args),
    seed: options.seed ?? 0,
    time: options.time ?? 0,
    frame: options.frame ?? 0,
    canvas: ctx.canvas,
    packageVersions: ctx.packageVersions,
    format: options.format,
  });
}

export function makeLoadedVariantCacheKey(
  ctx: RenderCacheContext,
  design: LoadedDesign,
  variant: LoadedVariant,
  format: RenderFormat,
  options: { optimize?: boolean } = {},
): string {
  const cacheFormat =
    options.optimize === true ? `${format}+optimize` : format;
  return makeVariantRenderCacheKey(ctx, design, {
    ...(variant.args !== undefined ? { args: variant.args } : {}),
    ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
    ...(variant.time !== undefined ? { time: variant.time } : {}),
    ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
    format: cacheFormat,
  });
}

export function readMetaDimension(
  meta: Record<string, unknown>,
  key: "width" | "height",
): number | undefined {
  const value = meta[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
