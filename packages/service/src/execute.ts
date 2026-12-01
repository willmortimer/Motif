import { OperationRequestSchema } from "@motif/contracts";
import { hashContent } from "@motif/core";
import { loadProject, resolveSelector, type LoadedVariant } from "@motif/project";
import {
  encodePngToFormat,
  optimizeSvg,
  rasterizeSvgToPng,
  renderDesign,
  type RenderDesignResult,
} from "@motif/renderer";

import {
  resolveSourceDigest,
  revisionHashForRender,
} from "./revision-digest.ts";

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
};

export type WorkerFailure = {
  ok: false;
  code: string;
  error: string;
};

export type WorkerResult = WorkerSuccess | WorkerFailure;

export {
  buildRevisionHashInput,
  dependencyDigestForResolvedArgs,
  revisionHashForRender,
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
    const variantArgs = variantArgsForRender(match.variant, parameterResolvedArgs);
    const resolvedArgsRecord = recordFromVariantArgs(variantArgs);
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
      pixelRatio: match.design.definition.canvas.pixelRatio ?? 1,
    });
    const diagnostics = [...outputs.diagnostics];
    if (parameterResolvedArgs !== undefined) {
      const sourceDigest = await resolveSourceDigest(
        project,
        match.design,
        rendered.svg,
      );
      const digest = revisionHashForRender({
        projectId: request.projectId,
        designId: match.designId,
        variantId: match.variantId,
        sourceDigest,
        resolvedArgs: resolvedArgsRecord,
        renderProfileId: request.profile.id,
      });
      diagnostics.push(`revisionHash ${digest}`);
    }
    return {
      ok: true,
      operation: "design.render",
      implementation: "node:@motif/renderer",
      timingsMs: { render: Date.now() - started },
      diagnostics,
      outputs: outputs.staged,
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
}): Promise<{
  staged: StagedOutput[];
  diagnostics: string[];
}> {
  const staged: StagedOutput[] = [];
  const diagnostics: string[] = [];
  let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;
  const { rendered } = input;

  for (const format of input.formats) {
    if (
      rendered.raster !== undefined &&
      rendered.svg === undefined &&
      RASTER_FORMATS.has(format)
    ) {
      const encoded =
        format === "png"
          ? {
              data: rendered.raster,
              width: rendered.artifact.width,
              height: rendered.artifact.height,
            }
          : await encodePngToFormat(rendered.raster, format as "webp" | "jpeg" | "avif");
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
    pngRaster ??= rasterizeSvgToPng(svg, { pixelRatio: input.pixelRatio });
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

function variantArgsForRender(
  variant: LoadedVariant,
  parameterResolvedArgs: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (parameterResolvedArgs !== undefined) {
    return parameterResolvedArgs;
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
