import {
  fetchServiceBytes,
  fetchServiceJson,
  toolPayload,
} from "./service.ts";

export interface InspectArtifactArgs {
  artifactId?: string;
  revision?: string;
}

/**
 * Read an artifact by id, or the inspection/artwork outputs named on a
 * revision's design.render receipt. Does not invent measurements.
 */
export async function inspectArtifact(args: InspectArtifactArgs) {
  if (args.artifactId !== undefined && args.artifactId.trim().length > 0) {
    return inspectByArtifactId(args.artifactId.trim());
  }
  if (args.revision !== undefined && args.revision.trim().length > 0) {
    return inspectByRevision(args.revision.trim());
  }
  return toolPayload(
    {
      ok: false,
      code: "http_error",
      error: "inspect_artifact requires artifactId or revision",
    },
    true,
  );
}

async function inspectByArtifactId(artifactId: string) {
  const bytesResult = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(artifactId)}`,
  );
  if (!bytesResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: bytesResult.code,
        error: bytesResult.error,
        artifactId,
      },
      true,
    );
  }

  const text = new TextDecoder().decode(bytesResult.bytes);
  if (
    bytesResult.mediaType.includes("json") ||
    text.trimStart().startsWith("{") ||
    text.trimStart().startsWith("[")
  ) {
    try {
      return toolPayload({
        ok: true,
        artifactId,
        mediaType: bytesResult.mediaType,
        inspection: JSON.parse(text) as unknown,
      });
    } catch {
      // Fall through to metadata-only response.
    }
  }

  return toolPayload({
    ok: true,
    artifactId,
    mediaType: bytesResult.mediaType,
    bytes: bytesResult.bytes.byteLength,
  });
}

async function inspectByRevision(revision: string) {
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

  const found = findRevisionReceipt(jobsResult.data, revision);
  if (found === null) {
    return toolPayload(
      {
        ok: false,
        code: "not_found",
        error: `no design.render receipt for revision ${revision}`,
        revision,
      },
      true,
    );
  }

  const inspectionId = pickOutputSha(found.outputs, (id, media) => {
    return (
      id.includes("inspect") ||
      id.startsWith("inspection:") ||
      (media.includes("json") && id.includes("inspection"))
    );
  });

  if (inspectionId !== null) {
    return inspectByArtifactId(inspectionId);
  }

  return toolPayload({
    ok: true,
    revision,
    jobId: found.jobId,
    receipt: found.receipt,
    outputs: found.outputs,
    diagnostics: found.diagnostics,
  });
}

function findRevisionReceipt(
  data: unknown,
  revision: string,
): {
  jobId: string | null;
  receipt: unknown;
  outputs: unknown[];
  diagnostics: string[];
} | null {
  if (data === null || typeof data !== "object") {
    return null;
  }
  const jobs = (data as { jobs?: unknown }).jobs;
  if (!Array.isArray(jobs)) {
    return null;
  }
  const marker = `revisionHash ${revision}`;
  for (const job of jobs) {
    if (job === null || typeof job !== "object") {
      continue;
    }
    const row = job as {
      id?: unknown;
      operation?: unknown;
      state?: unknown;
      receipt?: unknown;
    };
    if (String(row.operation ?? "") !== "design.render") {
      continue;
    }
    if (String(row.state ?? "") !== "succeeded") {
      continue;
    }
    const receipt = row.receipt;
    if (receipt === null || typeof receipt !== "object") {
      continue;
    }
    const diagnostics = (receipt as { diagnostics?: unknown }).diagnostics;
    if (
      !Array.isArray(diagnostics) ||
      !diagnostics.some((item) => typeof item === "string" && item === marker)
    ) {
      continue;
    }
    const outputs = (receipt as { outputs?: unknown }).outputs;
    return {
      jobId: typeof row.id === "string" ? row.id : null,
      receipt,
      outputs: Array.isArray(outputs) ? outputs : [],
      diagnostics: diagnostics.filter(
        (item): item is string => typeof item === "string",
      ),
    };
  }
  return null;
}

function pickOutputSha(
  outputs: unknown[],
  match: (id: string, mediaType: string) => boolean,
): string | null {
  for (const output of outputs) {
    if (output === null || typeof output !== "object") {
      continue;
    }
    const row = output as {
      id?: unknown;
      sha256?: unknown;
      mediaType?: unknown;
    };
    if (typeof row.sha256 !== "string") {
      continue;
    }
    const id = typeof row.id === "string" ? row.id : "";
    const media = typeof row.mediaType === "string" ? row.mediaType : "";
    if (match(id, media)) {
      return row.sha256;
    }
  }
  return null;
}
