import { hashContent } from "@motif/core";

import { stableStringify } from "./stable-json.ts";

export interface RenderCacheCanvas {
  width: number;
  height: number;
  pixelRatio?: number;
  background?: string | "transparent";
  viewBox?: readonly [number, number, number, number];
}

/**
 * Inputs hashed into a render cache key.
 *
 * Formula (SHA-256 of stable JSON):
 * - design source: content hash, or `path` + `mtimeMs`
 * - adapterId
 * - resolvedArgs (stable JSON)
 * - seed / time / frame
 * - canvas
 * - packageVersions
 * - format (svg | png | webp) so formats cache independently
 */
export interface RenderCacheKeyInput {
  /** Raw design module / SVG source bytes or text. Preferred over path+mtime. */
  sourceContent?: string | Uint8Array;
  /** Absolute or project-relative design path (used with sourceMtimeMs). */
  sourcePath?: string;
  /** Filesystem mtime in milliseconds (used with sourcePath). */
  sourceMtimeMs?: number;
  adapterId: string;
  resolvedArgs: Record<string, unknown>;
  seed: number;
  time: number;
  frame: number;
  canvas: RenderCacheCanvas;
  /** e.g. `@motif/core@0.0.0;@motif/renderer@0.0.0` */
  packageVersions: string;
  format: string;
}

/**
 * Build a content-addressed render cache key.
 *
 * Key = sha256(stableJSON({
 *   source: { kind: "content", hash } | { kind: "pathMtime", path, mtimeMs },
 *   adapterId,
 *   resolvedArgs,
 *   seed, time, frame,
 *   canvas,
 *   packageVersions,
 *   format
 * }))
 */
export function makeRenderCacheKey(input: RenderCacheKeyInput): string {
  const source = resolveSourceIdentity(input);
  const payload = {
    source,
    adapterId: input.adapterId,
    resolvedArgs: input.resolvedArgs,
    seed: input.seed,
    time: input.time,
    frame: input.frame,
    canvas: normalizeCanvas(input.canvas),
    packageVersions: input.packageVersions,
    format: input.format,
  };
  return hashContent(stableStringify(payload));
}

function resolveSourceIdentity(input: RenderCacheKeyInput):
  | { kind: "content"; hash: string }
  | { kind: "pathMtime"; path: string; mtimeMs: number } {
  if (input.sourceContent !== undefined) {
    return {
      kind: "content",
      hash: hashContent(input.sourceContent),
    };
  }

  if (input.sourcePath !== undefined && input.sourceMtimeMs !== undefined) {
    return {
      kind: "pathMtime",
      path: input.sourcePath,
      mtimeMs: input.sourceMtimeMs,
    };
  }

  throw new Error(
    "makeRenderCacheKey requires sourceContent, or sourcePath + sourceMtimeMs",
  );
}

function normalizeCanvas(canvas: RenderCacheCanvas): Record<string, unknown> {
  const normalized: Record<string, unknown> = {
    width: canvas.width,
    height: canvas.height,
  };
  if (canvas.pixelRatio !== undefined) {
    normalized.pixelRatio = canvas.pixelRatio;
  }
  if (canvas.background !== undefined) {
    normalized.background = canvas.background;
  }
  if (canvas.viewBox !== undefined) {
    normalized.viewBox = [...canvas.viewBox];
  }
  return normalized;
}
