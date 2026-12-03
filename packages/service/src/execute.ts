import {
  OperationRequestSchema,
  type RenderIdentityProfile,
} from "@motif/contracts";
import { hashContent } from "@motif/core";
import { loadProject, resolveSelector, type LoadedVariant } from "@motif/project";
import {
  encodePngToFormat,
  optimizeSvg,
  rasterizeSvgToPng,
  readSvgSize,
  renderDesign,
  resizePng,
  type RenderDesignResult,
} from "@motif/renderer";

import {
  resolveDesignRenderIdentities,
  type CacheDisposition,
} from "./revision-digest.ts";

export type { CacheDisposition };

const RASTER_FORMATS = new Set(["png", "webp", "jpeg", "avif"]);
const ALL_FORMATS = new Set(["svg", "png", "webp", "jpeg", "avif"]);

const MEDIA_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  jpeg: "image/jpeg",
  avif: "image/avif",
  construction: "application/json",
};

export type StagedOutput = {
  id: string;
  sha256: string;
  mediaType: string;
  bytes: number;
  base64: string;
};

/**
 * Successful design.render does not write the caller's `out` file and does
 * not publish the content-addressed store. Python checks these bytes and
 * publishes them after the process exits 0.
 */
export type WorkerSuccess = {
  ok: true;
  operation: "design.render";
  implementation: string;
  timingsMs: { render: number };
  diagnostics: string[];
  outputs: StagedOutput[];
  cache: CacheDisposition;
};

export type WorkerFailure = {
  ok: false;
  code: string;
  error: string;
};

export type WorkerResult = WorkerSuccess | WorkerFailure;

export {
  buildDesignRevisionHashInput,
  buildRenderIdentityHashInput,
  buildRevisionHashInput,
  designRevisionHashForRender,
  emptyDigestList,
  projectFingerprintDigest,
  renderIdentityHashForRender,
  resolveDesignRenderIdentities,
  resolveSourceDigest,
  revisionHashForRender,
  walkDesignDependencies,
} from "./revision-digest.ts";

export async function executeOperation(input: unknown): Promise<WorkerResult> {
  if (!isRecord(input) || typeof input.operation !== "string") {
    return fail("invalid_request", "operation must be a JSON object");
  }
  if (input.operation !== "design.render") {
    return fail("not_implemented", `${input.operation} is not implemented`);
  }

  const parsed = OperationRequestSchema.safeParse(input);
  if (!parsed.success) {
    return fail("invalid_request", "design.render request is invalid");
  }
  const request = parsed.data;
  const projectRoot = readString(request.parameters, "projectRoot");
  const selector = readString(request.parameters, "selector");
  if (projectRoot === undefined || selector === undefined) {
    return fail("invalid_request", "design.render requires projectRoot and selector");
  }

  const started = Date.now();
  try {
    const project = await loadProject(projectRoot);
    const matches = resolveSelector(project, selector).matches;
    if (matches.length !== 1) {
      return fail(
        "render_failed",
        `selector "${selector}" matched ${matches.length} variants`,
      );
    }
    const match = matches[0];
    if (match === undefined) {
      return fail("render_failed", `selector "${selector}" matched nothing`);
    }
    const formats = readFormats(request.parameters, request.profile.format);
    const optimize = request.parameters.optimize === true;
    const parameterResolvedArgs = readPlainObject(request.parameters, "resolvedArgs");
    const argOverrides = readPlainObject(request.parameters, "argOverrides");
    const variantArgs = variantArgsForRender(
      match.variant,
      parameterResolvedArgs,
      argOverrides,
    );
    const resolvedArgsRecord = recordFromVariantArgs(variantArgs);
    const pixelRatio =
      readPositiveNumber(request.parameters, "pixelRatio") ??
      match.design.definition.canvas.pixelRatio ??
      1;
    const rasterFit =
      request.parameters.rasterFit === "aspect" ? "aspect" : "exact";
    const rendered = renderDesign({
      design: match.design.definition,
      ...(variantArgs !== undefined ? { variantArgs } : {}),
      request: {
        designId: match.designId,
        variantId: match.variantId,
        ...(match.variant.seed !== undefined ? { seed: match.variant.seed } : {}),
        ...(match.variant.time !== undefined ? { time: match.variant.time } : {}),
        ...(match.variant.frame !== undefined ? { frame: match.variant.frame } : {}),
      },
    });
    const outputs = await stageFormats({
      designId: match.designId,
      variantId: match.variantId,
      formats,
      optimize,
      rendered,
      pixelRatio,
      width: request.profile.width,
      height: request.profile.height,
      rasterFit,
    });
    const identityProfile: RenderIdentityProfile = {
      id: request.profile.id,
      width: request.profile.width,
      height: request.profile.height,
      format: request.profile.format,
      background: request.profile.background,
      renderer: request.profile.renderer,
      rendererVersion: request.profile.rendererVersion,
      pixelRatio,
    };
    const identities = await resolveDesignRenderIdentities({
      project,
      design: match.design,
      variant: match.variant,
      projectId: request.projectId,
      resolvedArgs: resolvedArgsRecord,
      profile: identityProfile,
      output: { format: request.profile.format },
      ...(rendered.svg !== undefined ? { fallbackSvg: rendered.svg } : {}),
    });
    const diagnostics = [...outputs.diagnostics];
    diagnostics.push(`revisionHash ${identities.designRevision}`);
    diagnostics.push(`renderIdentity ${identities.renderIdentity}`);
    if (identities.cache === "uncacheable") {
      diagnostics.push("cache uncacheable");
    }
    return {
      ok: true,
      operation: "design.render",
      implementation: "node:@motif/renderer",
      timingsMs: { render: Date.now() - started },
      diagnostics,
      outputs: outputs.staged,
      cache: identities.cache,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail("render_failed", message);
  }
}

function fail(code: string, error: string): WorkerFailure {
  return { ok: false, code, error: shorten(error) };
}

async function stageFormats(input: {
  designId: string;
  variantId: string;
  formats: string[];
  optimize: boolean;
  rendered: RenderDesignResult;
  pixelRatio: number;
  width: number;
  height: number;
  rasterFit: "exact" | "aspect";
}): Promise<{
  staged: StagedOutput[];
  diagnostics: string[];
}> {
  const staged: StagedOutput[] = [];
  const diagnostics: string[] = [];
  let pngRaster: Awaited<ReturnType<typeof rasterToProfilePng>> | undefined;
  const { rendered } = input;

  for (const format of input.formats) {
    if (
      rendered.raster !== undefined &&
      rendered.svg === undefined &&
      RASTER_FORMATS.has(format)
    ) {
      const sized = await ensurePngMatchesProfile(
        {
          data: rendered.raster,
          width: rendered.artifact.width,
          height: rendered.artifact.height,
        },
        input.width,
        input.height,
      );
      if (format === "png") {
        pushStaged(staged, diagnostics, {
          format,
          bytes: sized.data,
          width: sized.width,
          height: sized.height,
        });
        continue;
      }
      const encoded = await encodePngToFormat(
        sized.data,
        format as "webp" | "jpeg" | "avif",
      );
      pushStaged(staged, diagnostics, {
        format,
        bytes: encoded.data,
        width: encoded.width,
        height: encoded.height,
      });
      continue;
    }

    if (rendered.svg === undefined) {
      throw new Error(
        `Render produced no SVG for ${input.designId}/${input.variantId}`,
      );
    }
    const svg = input.optimize
      ? optimizeSvg(rendered.svg, { mode: "production" })
      : rendered.svg;

    if (format === "svg") {
      pushStaged(staged, diagnostics, {
        format,
        bytes: svg,
        width: rendered.artifact.width,
        height: rendered.artifact.height,
      });
      continue;
    }

    if (!RASTER_FORMATS.has(format)) {
      throw new Error(`Unsupported format "${format}"`);
    }
    pngRaster ??= await rasterToProfilePng(svg, input);
    diagnostics.push(
      `renderer ${pngRaster.renderer} ${pngRaster.rendererVersion}`,
    );
    if (format === "png") {
      pushStaged(staged, diagnostics, {
        format,
        bytes: pngRaster.data,
        width: pngRaster.width,
        height: pngRaster.height,
      });
      continue;
    }
    const encoded = await encodePngToFormat(
      pngRaster.data,
      format as "webp" | "jpeg" | "avif",
    );
    pushStaged(staged, diagnostics, {
      format,
      bytes: encoded.data,
      width: encoded.width,
      height: encoded.height,
    });
  }

  if (rendered.construction !== undefined) {
    const json = JSON.stringify(rendered.construction);
    pushStaged(staged, diagnostics, {
      format: "construction",
      bytes: json,
      width: 0,
      height: 0,
    });
  }

  return { staged, diagnostics };
}

function pushStaged(
  staged: StagedOutput[],
  diagnostics: string[],
  artifact: {
    format: string;
    bytes: string | Uint8Array;
    width: number;
    height: number;
  },
): void {
  const encoded = stageBytes(artifact.bytes);
  const mediaType = MEDIA_TYPES[artifact.format] ?? "application/octet-stream";
  const outputId =
    artifact.format === "construction"
      ? `construction:${encoded.sha256.slice(0, 8)}`
      : `out-${artifact.format}-${encoded.sha256.slice(0, 8)}`;
  staged.push({
    id: outputId,
    sha256: encoded.sha256,
    mediaType,
    bytes: encoded.byteLength,
    base64: encoded.base64,
  });
  // Python publishes this path from the staged bytes. Node does not write it.
  const prefix = encoded.sha256.slice(0, 2);
  const relativePath = `.motif/objects/sha256/${prefix}/${encoded.sha256}`;
  diagnostics.push(
    `artifact ${artifact.format} ${artifact.width} ${artifact.height} ${relativePath}`,
  );
  if (artifact.format === "construction") {
    diagnostics.push(`construction ${encoded.sha256}`);
  }
}

function stageBytes(bytes: string | Uint8Array): {
  sha256: string;
  base64: string;
  byteLength: number;
} {
  const data = typeof bytes === "string" ? Buffer.from(bytes, "utf8") : Buffer.from(bytes);
  return {
    sha256: hashContent(data),
    base64: data.toString("base64"),
    byteLength: data.byteLength,
  };
}

function readFormats(
  parameters: Record<string, unknown>,
  fallback: string,
): string[] {
  const value = parameters.formats;
  const requested = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [fallback];
  if (requested.length === 0) {
    throw new Error("at least one format is required");
  }
  for (const format of requested) {
    if (!ALL_FORMATS.has(format)) {
      throw new Error(`Unsupported format "${format}"`);
    }
  }
  return requested;
}

async function rasterToProfilePng(
  svg: string,
  input: {
    pixelRatio: number;
    width: number;
    height: number;
    rasterFit: "exact" | "aspect";
  },
): Promise<{
  data: Uint8Array;
  width: number;
  height: number;
  renderer: string;
  rendererVersion: string;
}> {
  // Native motif-svg at the profile size. Aspect fit is opt-in (actual-size);
  // optical studies keep the requested width and height.
  const target = profileRasterSize(
    svg,
    input.width,
    input.height,
    input.rasterFit,
  );
  const raster = rasterizeSvgToPng(svg, {
    width: target.width,
    height: target.height,
  });
  if (raster.width === target.width && raster.height === target.height) {
    return {
      data: raster.data,
      width: raster.width,
      height: raster.height,
      renderer: raster.renderer,
      rendererVersion: raster.rendererVersion,
    };
  }
  // Native size missed the request — fall back to sharp only for other formats'
  // intermediate PNG. Actual-size observations reject mismatched decode in Python.
  const sized = await ensurePngMatchesProfile(
    { data: raster.data, width: raster.width, height: raster.height },
    target.width,
    target.height,
  );
  return {
    data: sized.data,
    width: sized.width,
    height: sized.height,
    renderer: raster.renderer,
    rendererVersion: raster.rendererVersion,
  };
}

/**
 * Exact fit uses the profile width and height. Aspect fit keeps the profile
 * width and derives height from the SVG so motif-svg does not stretch.
 */
function profileRasterSize(
  svg: string,
  profileWidth: number,
  profileHeight: number,
  fit: "exact" | "aspect",
): { width: number; height: number } {
  const width = Math.max(1, Math.round(profileWidth));
  const profileHeightPx = Math.max(1, Math.round(profileHeight));
  if (fit !== "aspect") {
    return { width, height: profileHeightPx };
  }
  try {
    const svgSize = readSvgSize(svg);
    if (svgSize.width > 0 && svgSize.height > 0) {
      const height = Math.max(
        1,
        Math.round((width * svgSize.height) / svgSize.width),
      );
      return { width, height };
    }
  } catch {
    // keep profile height
  }
  return { width, height: profileHeightPx };
}

async function ensurePngMatchesProfile(
  png: { data: Uint8Array; width: number; height: number },
  width: number,
  height: number,
): Promise<{ data: Uint8Array; width: number; height: number }> {
  if (png.width === width && png.height === height) {
    return png;
  }
  const data = await resizePng(png.data, width, height);
  return { data, width, height };
}

function variantArgsForRender(
  variant: LoadedVariant,
  parameterResolvedArgs: Record<string, unknown> | undefined,
  argOverrides: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  // resolvedArgs keeps wholesale replacement for existing callers.
  if (parameterResolvedArgs !== undefined) {
    return parameterResolvedArgs;
  }
  // argOverrides merges one (or more) keys onto the variant argument map.
  if (argOverrides !== undefined) {
    return { ...(variant.args ?? {}), ...argOverrides };
  }
  return variant.args;
}

function recordFromVariantArgs(
  variantArgs: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (variantArgs === undefined) {
    return {};
  }
  return variantArgs;
}

function readPlainObject(
  parameters: Record<string, unknown>,
  key: string,
): Record<string, unknown> | undefined {
  const value = parameters[key];
  if (!isRecord(value)) {
    return undefined;
  }
  return value;
}

function readString(
  parameters: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = parameters[key];
  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }
  return value;
}

function readPositiveNumber(
  parameters: Record<string, unknown>,
  key: string,
): number | undefined {
  const value = parameters[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shorten(text: string): string {
  const trimmed = text.trim();
  if (trimmed.includes("<svg") || trimmed.toLowerCase().includes("base64")) {
    return "render failed";
  }
  return trimmed.length > 2000 ? trimmed.slice(0, 2000) : trimmed;
}
