import path from "node:path";

import { hashContent } from "@motif/core";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { BoardFlags, RenderFormat } from "../parse-argv.ts";
import { CliError } from "../protocol.ts";
import {
  encodePngToFormat,
  normalizeSvg,
  rasterizeSvgToPng,
} from "@motif/renderer";

import type { BoardArtifactResult, BoardResult } from "./board.ts";

interface BoardRenderResponse {
  ok?: boolean;
  boardId?: string;
  sha256?: string;
  mediaType?: string;
}

function motifServiceUrlFromEnv(): string {
  const raw = process.env.MOTIF_SERVICE_URL;
  if (raw === undefined || raw.trim() === "") {
    throw new CliError(
      "MOTIF_SERVICE_URL is not set",
      ExitCode.Config,
    );
  }
  return raw.replace(/\/$/, "");
}

function boardSelector(flags: BoardFlags): string | undefined {
  const params = new URLSearchParams();
  if (flags.design !== undefined) {
    params.set("design", flags.design);
  }
  if (flags.designs !== undefined) {
    params.set("designs", flags.designs.join(","));
  }
  const value = params.toString();
  return value.length > 0 ? value : undefined;
}

async function postBoardRender(
  baseUrl: string,
  body: unknown,
): Promise<BoardRenderResponse> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/boards/render`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(
      `Motif service board.render failed: ${message}`,
      ExitCode.Render,
    );
  }
  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw new CliError(
      `Motif service board.render returned non-JSON (${response.status})`,
      ExitCode.Render,
    );
  }
  if (!response.ok) {
    const message = readErrorMessage(parsed) ?? `HTTP ${response.status}`;
    throw new CliError(message, ExitCode.Render);
  }
  return parsed as BoardRenderResponse;
}

async function fetchArtifactSvg(
  baseUrl: string,
  sha256: string,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/artifacts/${encodeURIComponent(sha256)}`, {
      signal: AbortSignal.timeout(120_000),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(
      `Motif service artifact fetch failed: ${message}`,
      ExitCode.Render,
    );
  }
  if (!response.ok) {
    throw new CliError(
      `Motif service artifact fetch failed (${response.status})`,
      ExitCode.Render,
      { sha256 },
    );
  }
  return response.text();
}

function readErrorMessage(body: unknown): string | undefined {
  if (body === null || typeof body !== "object") {
    return undefined;
  }
  const record = body as Record<string, unknown>;
  if (typeof record.error === "string") {
    return record.error;
  }
  const detail = record.detail;
  if (detail !== null && typeof detail === "object" && !Array.isArray(detail)) {
    const nested = (detail as { error?: unknown }).error;
    if (typeof nested === "string") {
      return nested;
    }
  }
  return undefined;
}

function relativeOutputPath(projectRoot: string, absolutePath: string): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative.split(path.sep).join("/");
}

export async function fetchBoardSvgViaService(flags: BoardFlags): Promise<{
  boardId: string;
  svg: string;
  sha256: string;
  normalized: ReturnType<typeof normalizeSvg>;
  projectRoot: string;
  boardsOut: string;
}> {
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const baseUrl = motifServiceUrlFromEnv();
  const selector = boardSelector(flags);
  const body = {
    projectRoot: project.root,
    boardId: flags.boardId,
    ...(selector !== undefined ? { selector } : {}),
  };
  const rendered = await postBoardRender(baseUrl, body);
  if (rendered.ok !== true || typeof rendered.sha256 !== "string") {
    throw new CliError("board.render did not return sha256", ExitCode.Render, {
      boardId: flags.boardId,
    });
  }
  const svg = await fetchArtifactSvg(baseUrl, rendered.sha256);
  const normalized = normalizeSvg(svg);
  if (hashContent(normalized.svg) !== rendered.sha256) {
    throw new CliError(
      "board.render artifact hash does not match normalized svg",
      ExitCode.Render,
      { boardId: flags.boardId, sha256: rendered.sha256 },
    );
  }
  const boardsOut = flags.out
    ? path.resolve(flags.out)
    : path.join(project.outputDir, "boards");
  return {
    boardId: flags.boardId,
    svg: normalized.svg,
    sha256: rendered.sha256,
    normalized,
    projectRoot: project.root,
    boardsOut,
  };
}

export async function boardArtifactsFromSvg(
  input: {
    projectRoot: string;
    boardsOut: string;
    boardId: string;
    svg: string;
    sha256: string;
    normalized: ReturnType<typeof normalizeSvg>;
  },
  formats: readonly RenderFormat[],
): Promise<BoardArtifactResult[]> {
  const { boardId, boardsOut, normalized, projectRoot, sha256, svg } = input;
  const artifacts: BoardArtifactResult[] = [];
  let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;

  for (const format of formats) {
    const absolutePath = path.join(boardsOut, `${boardId}.${format}`);
    if (format === "svg") {
      artifacts.push({
        format,
        path: relativeOutputPath(projectRoot, absolutePath),
        absolutePath,
        width: normalized.width,
        height: normalized.height,
        hash: sha256,
        sha256,
      });
      continue;
    }

    pngRaster ??= rasterizeSvgToPng(svg, { pixelRatio: 1 });

    if (format === "png") {
      const contentHash = hashContent(pngRaster.data);
      artifacts.push({
        format,
        path: relativeOutputPath(projectRoot, absolutePath),
        absolutePath,
        width: pngRaster.width,
        height: pngRaster.height,
        hash: contentHash,
        sha256: contentHash,
      });
      continue;
    }

    if (format === "webp" || format === "jpeg" || format === "avif") {
      const encoded = await encodePngToFormat(pngRaster.data, format);
      const contentHash = hashContent(encoded.data);
      artifacts.push({
        format,
        path: relativeOutputPath(projectRoot, absolutePath),
        absolutePath,
        width: encoded.width,
        height: encoded.height,
        hash: contentHash,
        sha256: contentHash,
      });
      continue;
    }

    const _exhaustive: never = format;
    throw new CliError(`Unsupported format: ${_exhaustive}`, ExitCode.Usage);
  }

  return artifacts;
}

export function toBoardResult(
  boardId: string,
  artifacts: BoardArtifactResult[],
): BoardResult {
  return {
    ok: true,
    boardId,
    artifacts,
  };
}