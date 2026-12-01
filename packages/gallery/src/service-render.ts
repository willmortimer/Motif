import type { GalleryArgValue, GalleryDesign } from "./types.ts";
import { buildSelector } from "./api.ts";
import {
  constructionSha256FromDiagnostics,
  toGalleryConstructionGraph,
} from "./design-workspace/construction-graph.ts";
import type { GalleryConstructionGraph } from "./types.ts";

export const PARAM_RENDER_DEBOUNCE_MS = 200;

export type ServiceHealth = "unknown" | "ok" | "unavailable";

export interface DesignRenderJobRequest {
  schemaVersion: 1;
  projectId: string;
  operation: "design.render";
  inputs: [];
  parameters: {
    projectRoot: string;
    selector: string;
    resolvedArgs: Record<string, GalleryArgValue>;
  };
  profile: {
    schemaVersion: 1;
    id: string;
    width: number;
    height: number;
    format: "svg";
    background: null;
    renderer: string;
    rendererVersion: string;
  };
}

export function projectIdFromRoot(projectRoot: string): string {
  const parts = projectRoot.split(/[/\\]/).filter(Boolean);
  return parts.at(-1) ?? "project";
}

export function buildDesignRenderRequest(input: {
  projectRoot: string;
  design: GalleryDesign;
  variantId: string;
  resolvedArgs: Record<string, GalleryArgValue>;
}): DesignRenderJobRequest {
  const { design, projectRoot, variantId, resolvedArgs } = input;
  return {
    schemaVersion: 1,
    projectId: projectIdFromRoot(projectRoot),
    operation: "design.render",
    inputs: [],
    parameters: {
      projectRoot,
      selector: buildSelector(design.id, variantId),
      resolvedArgs,
    },
    profile: {
      schemaVersion: 1,
      id: "gallery-svg",
      width: design.canvas.width,
      height: design.canvas.height,
      format: "svg",
      background: null,
      renderer: "node",
      rendererVersion: "gallery",
    },
  };
}

export async function fetchServiceHealth(): Promise<ServiceHealth> {
  try {
    const response = await fetch("/api/v1/health");
    if (!response.ok) {
      return "unavailable";
    }
    const body = (await response.json()) as { ok?: boolean };
    return body.ok === true ? "ok" : "unavailable";
  } catch {
    return "unavailable";
  }
}

interface JobOutputRecord {
  id?: string;
  sha256?: string;
  mediaType?: string;
  format?: string;
}

interface JobRecord {
  id: string;
  state: string;
  diagnostics?: string[];
  receipt?: {
    diagnostics?: string[];
    outputs?: JobOutputRecord[];
  } | null;
  errorText?: string | null;
}

const TERMINAL_JOB_STATES = new Set(["succeeded", "failed", "cancelled"]);

export async function submitDesignRender(
  request: DesignRenderJobRequest,
): Promise<string> {
  const response = await fetch("/api/v1/operations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Render submit failed (${response.status})`);
  }
  const body = (await response.json()) as { id?: string };
  if (typeof body.id !== "string" || body.id.length === 0) {
    throw new Error("Render submit returned no job id");
  }
  return body.id;
}

export async function waitForJob(jobId: string, signal?: AbortSignal): Promise<JobRecord> {
  while (true) {
    if (signal?.aborted) {
      throw new DOMException("Render polling aborted", "AbortError");
    }
    const response = await fetch(`/api/v1/jobs/${encodeURIComponent(jobId)}`, {
      ...(signal !== undefined ? { signal } : {}),
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `Job poll failed (${response.status})`);
    }
    const job = (await response.json()) as JobRecord;
    if (TERMINAL_JOB_STATES.has(job.state)) {
      return job;
    }
    await sleep(200, signal);
  }
}

export function pickRevisionHashFromJob(job: JobRecord): string | undefined {
  for (const line of collectJobDiagnostics(job)) {
    const trimmed = line.trim();
    const match = /^revisionHash\s+([a-f0-9]{64})$/.exec(trimmed);
    if (match?.[1] !== undefined) {
      return match[1];
    }
  }
  return undefined;
}

export function pickSvgArtifactSha256(job: JobRecord): string | undefined {
  const outputs = job.receipt?.outputs;
  if (!outputs) {
    return undefined;
  }
  const svg = outputs.find(
    (output) =>
      output.mediaType === "image/svg+xml" ||
      output.mediaType?.includes("svg") ||
      output.format === "svg",
  );
  return svg?.sha256 ?? outputs[0]?.sha256;
}

export function pickConstructionArtifactSha256(
  job: JobRecord,
): string | undefined {
  const outputs = job.receipt?.outputs;
  if (outputs) {
    const json = outputs.find(
      (output) =>
        output.id?.startsWith("construction:") ||
        (output.mediaType === "application/json" &&
          output.id?.includes("construction")),
    );
    if (typeof json?.sha256 === "string" && json.sha256.length > 0) {
      return json.sha256;
    }
  }
  const diagnostics = collectJobDiagnostics(job);
  return constructionSha256FromDiagnostics(diagnostics);
}

function collectJobDiagnostics(job: JobRecord): string[] {
  const lines: string[] = [];
  if (Array.isArray(job.diagnostics)) {
    lines.push(...job.diagnostics);
  }
  if (Array.isArray(job.receipt?.diagnostics)) {
    lines.push(...job.receipt.diagnostics);
  }
  return lines;
}

export async function fetchConstructionGraph(
  sha256: string,
  signal?: AbortSignal,
): Promise<GalleryConstructionGraph | undefined> {
  const response = await fetch(`/api/v1/artifacts/${sha256}`, {
    ...(signal !== undefined ? { signal } : {}),
  });
  if (!response.ok) {
    return undefined;
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return undefined;
  }
  return toGalleryConstructionGraph(body);
}

export async function fetchArtifactObjectUrl(
  sha256: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(`/api/v1/artifacts/${sha256}`, {
    ...(signal !== undefined ? { signal } : {}),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Artifact fetch failed (${response.status})`);
  }
  const bytes = await response.arrayBuffer();
  const mediaType = response.headers.get("content-type") ?? "image/svg+xml";
  const blob = new Blob([bytes], { type: mediaType });
  return URL.createObjectURL(blob);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Render polling aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Render polling aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort);
  });
}