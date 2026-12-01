import path from "node:path";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { RenderFlags, RenderFormat } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { serviceBaseUrl, SERVICE_PORT } from "../python-bin.ts";
import { requireSingleSelectorMatch } from "../resolve-selector.ts";
import type { RenderArtifactResult, RenderResult } from "./render.ts";

interface ServiceArtifact {
  id?: string;
  sha256?: string;
  mediaType?: string;
  bytes?: number;
}

interface ServiceJob {
  id?: string;
  state?: string;
  diagnostics?: string[];
  errorCode?: string | null;
  errorText?: string | null;
  receipt?: {
    cache?: string;
    outputs?: ServiceArtifact[];
  } | null;
}

const POLL_MS = 200;
const JOB_TIMEOUT_MS = 120_000;

/**
 * Post `design.render` and wait. This path does not open SQLite and does not
 * render in-process when the service is down.
 */
export async function runServiceRender(
  flags: RenderFlags,
  options: { emit?: boolean } = {},
): Promise<RenderResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const match = requireSingleSelectorMatch(project, flags.selector);
  const { design, variant, designId, variantId } = match;
  const port = flags.servicePort ?? SERVICE_PORT;
  const baseUrl = serviceBaseUrl(port);
  const background = design.definition.canvas.background;
  const request = {
    schemaVersion: 1,
    projectId: project.root,
    operation: "design.render",
    inputs: [],
    parameters: {
      projectRoot: project.root,
      selector: flags.selector,
      formats: flags.formats,
      optimize: flags.optimize,
      ...(flags.out !== undefined ? { out: path.resolve(flags.out) } : {}),
    },
    profile: {
      schemaVersion: 1,
      id: "cli-render",
      width: design.definition.canvas.width,
      height: design.definition.canvas.height,
      format: flags.formats[0] ?? "svg",
      background: background ?? null,
      renderer: "node",
      rendererVersion: process.version,
    },
  };

  const created = await postJson(`${baseUrl}/api/v1/operations`, request, baseUrl);
  const jobId = readJobId(created);
  const job = await waitForJob(baseUrl, jobId);
  if (job.state === "failed") {
    throw new CliError(job.errorText ?? "design.render failed", ExitCode.Render, {
      jobId,
      ...(job.errorCode != null ? { code: job.errorCode } : {}),
    });
  }
  if (job.state === "cancelled") {
    throw new CliError(`Job ${jobId} was cancelled`, ExitCode.Render, { jobId });
  }
  if (job.state !== "succeeded") {
    throw new CliError(`Job ${jobId} ended in state ${job.state ?? "unknown"}`, ExitCode.Render, {
      jobId,
    });
  }

  const artifacts = artifactsFromJob(project.root, job, flags.formats);
  const cache = job.receipt?.cache === "hit" ? "hit" : "miss";
  const result: RenderResult = {
    ok: true,
    designId,
    variantId,
    cache,
    artifacts,
    ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
    ...(variant.time !== undefined ? { time: variant.time } : {}),
    ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
  };

  if (emit) {
    if (flags.json) {
      writeJson({ ...result, service: true, jobId });
    } else {
      writeLine(`Rendered ${designId}/${variantId} via service (job ${jobId})`);
      for (const artifact of artifacts) {
        writeLine(`  ${artifact.format}: ${artifact.path}`);
        writeLine(`    hash: ${artifact.hash}`);
      }
    }
    for (const artifact of artifacts) {
      writeDiagnostic(`wrote ${artifact.absolutePath}`);
    }
  }
  return result;
}

async function postJson(
  url: string,
  body: unknown,
  baseUrl: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw serviceDown(baseUrl);
  }
  if (response.status !== 202) {
    throw new CliError(
      `Motif service rejected design.render (${response.status})`,
      ExitCode.Render,
    );
  }
  return readJson(response);
}

async function waitForJob(baseUrl: string, jobId: string): Promise<ServiceJob> {
  const deadline = Date.now() + JOB_TIMEOUT_MS;
  while (Date.now() < deadline) {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/api/v1/jobs/${jobId}`, {
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw serviceDown(baseUrl);
    }
    if (!response.ok) {
      throw new CliError(
        `Motif service failed while waiting for job ${jobId} (${response.status})`,
        ExitCode.Render,
        { jobId },
      );
    }
    const job = (await readJson(response)) as ServiceJob;
    if (
      job.state === "succeeded" ||
      job.state === "failed" ||
      job.state === "cancelled"
    ) {
      return job;
    }
    await delay(POLL_MS);
  }
  throw new CliError(`Job ${jobId} did not finish`, ExitCode.Render, { jobId });
}

function artifactsFromJob(
  projectRoot: string,
  job: ServiceJob,
  formats: readonly RenderFormat[],
): RenderArtifactResult[] {
  const described = new Map<string, { width: number; height: number; relativePath: string }>();
  for (const line of job.diagnostics ?? []) {
    const match = /^artifact (\S+) (\S+) (\S+) (.+)$/.exec(line);
    if (match === null) {
      continue;
    }
    const format = match[1];
    const width = Number(match[2]);
    const height = Number(match[3]);
    const relativePath = match[4];
    if (
      format === undefined ||
      relativePath === undefined ||
      !Number.isFinite(width) ||
      !Number.isFinite(height)
    ) {
      continue;
    }
    described.set(format, { width, height, relativePath });
  }
  const outputs = job.receipt?.outputs ?? [];
  return formats.map((format, index) => {
    const output = outputs[index];
    const detail = described.get(format);
    const relativePath = detail?.relativePath ?? output?.id ?? format;
    const absolutePath = path.isAbsolute(relativePath)
      ? relativePath
      : path.resolve(projectRoot, relativePath);
    const hash = typeof output?.sha256 === "string" ? output.sha256 : "";
    return {
      format,
      path: relativePath,
      absolutePath,
      width: detail?.width ?? 0,
      height: detail?.height ?? 0,
      hash,
      sha256: hash,
    };
  });
}

function readJobId(body: unknown): string {
  if (!isRecord(body) || typeof body.id !== "string" || body.id.length === 0) {
    throw new CliError("Motif service did not return a job id", ExitCode.Render);
  }
  return body.id;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new CliError("Motif service returned non-JSON", ExitCode.Render);
  }
}

function serviceDown(baseUrl: string): CliError {
  return new CliError(
    `Motif service is not running at ${baseUrl}. Start it with motif serve.`,
    ExitCode.Config,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
