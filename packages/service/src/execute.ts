import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  OperationReceiptSchema,
  OperationRequestSchema,
  type OperationReceipt,
} from "@motif/contracts";
import { canonicalJson } from "@motif/contracts";
import { sha256Hex } from "@motif/contracts";
import { hashContent } from "@motif/core";
import { loadProject, resolveSelector, type MotifProject } from "@motif/project";
import {
  encodePngToFormat,
  optimizeSvg,
  rasterizeSvgToPng,
  renderDesign,
  type RenderDesignResult,
} from "@motif/renderer";

const RASTER_FORMATS = new Set(["png", "webp", "jpeg", "avif"]);
const ALL_FORMATS = new Set(["svg", "png", "webp", "jpeg", "avif"]);

const MEDIA_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  webp: "image/webp",
  jpeg: "image/jpeg",
  avif: "image/avif",
};

export type WorkerSuccess = {
  ok: true;
  receipt: OperationReceipt;
};

export type WorkerFailure = {
  ok: false;
  code: string;
  error: string;
};

export type WorkerResult = WorkerSuccess | WorkerFailure;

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
    const out = readString(request.parameters, "out");
    const outputRoot = out !== undefined ? path.resolve(out) : project.outputDir;
    const rendered = renderDesign({
      design: match.design.definition,
      ...(match.variant.args !== undefined ? { variantArgs: match.variant.args } : {}),
      request: {
        designId: match.designId,
        variantId: match.variantId,
        ...(match.variant.seed !== undefined ? { seed: match.variant.seed } : {}),
        ...(match.variant.time !== undefined ? { time: match.variant.time } : {}),
        ...(match.variant.frame !== undefined ? { frame: match.variant.frame } : {}),
      },
    });
    const outputs = await writeFormats({
      project,
      outputRoot,
      designId: match.designId,
      variantId: match.variantId,
      formats,
      optimize,
      rendered,
      pixelRatio: match.design.definition.canvas.pixelRatio ?? 1,
    });
    const receiptCandidate = {
      schemaVersion: 1 as const,
      operation: "design.render" as const,
      requestHash: sha256Hex(canonicalJson(request)),
      cache: "miss" as const,
      inputs: [],
      outputs: outputs.refs,
      implementation: "node:@motif/renderer",
      timingsMs: { render: Date.now() - started },
      diagnostics: outputs.diagnostics,
    };
    const receipt = OperationReceiptSchema.safeParse(receiptCandidate);
    if (!receipt.success) {
      return fail("render_failed", "design.render receipt was invalid");
    }
    return { ok: true, receipt: receipt.data };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail("render_failed", message);
  }
}

function fail(code: string, error: string): WorkerFailure {
  return { ok: false, code, error: shorten(error) };
}

async function writeFormats(input: {
  project: MotifProject;
  outputRoot: string;
  designId: string;
  variantId: string;
  formats: string[];
  optimize: boolean;
  rendered: RenderDesignResult;
  pixelRatio: number;
}): Promise<{
  refs: OperationReceipt["outputs"];
  diagnostics: string[];
}> {
  const refs: OperationReceipt["outputs"] = [];
  const diagnostics: string[] = [];
  let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;
  const { rendered } = input;

  for (const format of input.formats) {
    const absolutePath = path.join(
      input.outputRoot,
      input.designId,
      `${input.variantId}.${format}`,
    );
    await mkdir(path.dirname(absolutePath), { recursive: true });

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
      await writeFile(absolutePath, encoded.data);
      pushArtifact(input.project, refs, diagnostics, {
        format,
        absolutePath,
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
      await writeFile(absolutePath, svg, "utf8");
      pushArtifact(input.project, refs, diagnostics, {
        format,
        absolutePath,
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
    if (format === "png") {
      await writeFile(absolutePath, pngRaster.data);
      pushArtifact(input.project, refs, diagnostics, {
        format,
        absolutePath,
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
    await writeFile(absolutePath, encoded.data);
    pushArtifact(input.project, refs, diagnostics, {
      format,
      absolutePath,
      bytes: encoded.data,
      width: encoded.width,
      height: encoded.height,
    });
  }

  return { refs, diagnostics };
}

function pushArtifact(
  project: MotifProject,
  refs: OperationReceipt["outputs"],
  diagnostics: string[],
  artifact: {
    format: string;
    absolutePath: string;
    bytes: string | Uint8Array;
    width: number;
    height: number;
  },
): void {
  const sha256 = hashContent(artifact.bytes);
  const relativePath = relativeOutputPath(project.root, artifact.absolutePath);
  const mediaType = MEDIA_TYPES[artifact.format] ?? "application/octet-stream";
  const byteLength =
    typeof artifact.bytes === "string"
      ? Buffer.byteLength(artifact.bytes)
      : artifact.bytes.byteLength;
  refs.push({
    schemaVersion: 1,
    id: `out-${artifact.format}-${sha256.slice(0, 8)}`,
    sha256,
    mediaType,
    bytes: byteLength,
  });
  diagnostics.push(
    `artifact ${artifact.format} ${artifact.width} ${artifact.height} ${relativePath}`,
  );
}

function relativeOutputPath(projectRoot: string, absolutePath: string): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative.split(path.sep).join("/");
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
