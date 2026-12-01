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
 * Existing callers pass the original fields. Optional provenance fields are
 * included only when provided, so identical legacy inputs stay stable.
 * `resolvedArgs` is the arguments component of the key.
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
  operationSchemaVersion?: number;
  inputArtifactHashes?: readonly string[];
  transitiveSourceHashes?: readonly string[];
  references?: readonly string[];
  fontHashes?: readonly string[];
  renderProfile?: Record<string, unknown>;
  rendererVersions?: string | Record<string, string>;
  parameters?: Record<string, unknown>;
  environmentIdentity?: string;
  /**
   * `true` or a non-empty list of specifiers that could not be tracked.
   * Those renders are uncacheable.
   */
  untrackedDynamicImports?: boolean | readonly string[];
}

export class UncacheableRenderError extends Error {
  readonly uncacheable = true as const;

  constructor(message = "Untracked dynamic imports are uncacheable") {
    super(message);
    this.name = "UncacheableRenderError";
  }
}

export function isUntrackedDynamicImportValue(value: unknown): boolean {
  if (value === true) {
    return true;
  }
  return Array.isArray(value) && value.length > 0;
}

/**
 * Build a content-addressed render cache key.
 *
 * Throws {@link UncacheableRenderError} when dynamic imports cannot be tracked.
 * The facade must not store those renders.
 */
export function makeRenderCacheKey(input: RenderCacheKeyInput): string {
  if (isUntrackedDynamicImportValue(input.untrackedDynamicImports)) {
    throw new UncacheableRenderError();
  }

  const source = resolveSourceIdentity(input);
  const payload: Record<string, unknown> = {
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
  assignOptional(payload, "operationSchemaVersion", input.operationSchemaVersion);
  assignOptional(payload, "inputArtifactHashes", input.inputArtifactHashes);
  assignOptional(payload, "transitiveSourceHashes", input.transitiveSourceHashes);
  assignOptional(payload, "references", input.references);
  assignOptional(payload, "fontHashes", input.fontHashes);
  assignOptional(payload, "renderProfile", input.renderProfile);
  assignOptional(payload, "rendererVersions", input.rendererVersions);
  assignOptional(payload, "parameters", input.parameters);
  assignOptional(payload, "environmentIdentity", input.environmentIdentity);
  assignOptional(payload, "untrackedDynamicImports", input.untrackedDynamicImports);
  return hashContent(stableStringify(payload));
}

function assignOptional(
  payload: Record<string, unknown>,
  key: string,
  value: unknown,
): void {
  if (value !== undefined) {
    payload[key] = value;
  }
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
