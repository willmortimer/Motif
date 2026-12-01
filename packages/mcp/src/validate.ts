import { fetchServiceJson, toolPayload } from "./service.ts";

export interface ValidateArtifactArgs {
  jobId?: string;
  revision?: string;
  artifactId?: string;
}

/**
 * Report diagnostics already present on a receipt. Does not run a new validator.
 */
export async function validateArtifact(args: ValidateArtifactArgs) {
  if (args.jobId !== undefined && args.jobId.trim().length > 0) {
    return diagnosticsFromJob(args.jobId.trim());
  }
  if (args.revision !== undefined && args.revision.trim().length > 0) {
    return diagnosticsFromRevision(args.revision.trim());
  }
  if (args.artifactId !== undefined && args.artifactId.trim().length > 0) {
    return diagnosticsNamingArtifact(args.artifactId.trim());
  }
  return toolPayload(
    {
      ok: false,
      code: "http_error",
      error: "validate_artifact requires jobId, revision, or artifactId",
    },
    true,
  );
}

async function diagnosticsFromJob(jobId: string) {
  const result = await fetchServiceJson(
    `/api/v1/jobs/${encodeURIComponent(jobId)}`,
  );
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    jobId,
    diagnostics: collectDiagnostics(result.data),
    receipt:
      result.data !== null && typeof result.data === "object"
        ? ((result.data as { receipt?: unknown }).receipt ?? null)
        : null,
  });
}

async function diagnosticsFromRevision(revision: string) {
  const jobsResult = await fetchServiceJson("/api/v1/jobs");
  if (!jobsResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: jobsResult.code,
        error: jobsResult.error,
      },
      true,
    );
  }
  const jobs = readJobs(jobsResult.data);
  const marker = `revisionHash ${revision}`;
  for (const job of jobs) {
    if (String(job.operation ?? "") !== "design.render") {
      continue;
    }
    if (String(job.state ?? "") !== "succeeded") {
      continue;
    }
    const receiptDiagnostics = receiptDiagnosticLines(job.receipt);
    if (!receiptDiagnostics.includes(marker)) {
      continue;
    }
    return toolPayload({
      ok: true,
      revision,
      jobId: typeof job.id === "string" ? job.id : null,
      diagnostics: collectDiagnostics(job),
      receipt: job.receipt ?? null,
    });
  }
  return toolPayload(
    {
      ok: false,
      code: "not_found",
      error: `no receipt diagnostics for revision ${revision}`,
      revision,
    },
    true,
  );
}

async function diagnosticsNamingArtifact(artifactId: string) {
  const jobsResult = await fetchServiceJson("/api/v1/jobs");
  if (!jobsResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: jobsResult.code,
        error: jobsResult.error,
      },
      true,
    );
  }
  for (const job of readJobs(jobsResult.data)) {
    const outputs =
      job.receipt !== null && typeof job.receipt === "object"
        ? (job.receipt as { outputs?: unknown }).outputs
        : undefined;
    if (!Array.isArray(outputs)) {
      continue;
    }
    const named = outputs.some((output) => {
      if (output === null || typeof output !== "object") {
        return false;
      }
      const sha = (output as { sha256?: unknown }).sha256;
      return typeof sha === "string" && sha === artifactId;
    });
    if (!named) {
      continue;
    }
    return toolPayload({
      ok: true,
      artifactId,
      jobId: typeof job.id === "string" ? job.id : null,
      diagnostics: collectDiagnostics(job),
      receipt: job.receipt ?? null,
    });
  }
  return toolPayload(
    {
      ok: false,
      code: "not_found",
      error: `no receipt names artifact ${artifactId}`,
      artifactId,
    },
    true,
  );
}

function readJobs(data: unknown): Array<{
  id?: unknown;
  operation?: unknown;
  state?: unknown;
  diagnostics?: unknown;
  receipt?: unknown;
}> {
  if (data === null || typeof data !== "object") {
    return [];
  }
  const jobs = (data as { jobs?: unknown }).jobs;
  if (!Array.isArray(jobs)) {
    return [];
  }
  return jobs.filter(
    (job): job is Record<string, unknown> =>
      job !== null && typeof job === "object",
  );
}

function collectDiagnostics(job: unknown): string[] {
  if (job === null || typeof job !== "object") {
    return [];
  }
  const lines: string[] = [];
  const top = (job as { diagnostics?: unknown }).diagnostics;
  if (Array.isArray(top)) {
    for (const item of top) {
      if (typeof item === "string") {
        lines.push(item);
      }
    }
  }
  lines.push(...receiptDiagnosticLines((job as { receipt?: unknown }).receipt));
  return lines;
}

function receiptDiagnosticLines(receipt: unknown): string[] {
  if (receipt === null || typeof receipt !== "object") {
    return [];
  }
  const diagnostics = (receipt as { diagnostics?: unknown }).diagnostics;
  if (!Array.isArray(diagnostics)) {
    return [];
  }
  return diagnostics.filter((item): item is string => typeof item === "string");
}
