import path from "node:path";

import {
  bytesToBase64,
  fetchServiceBytes,
  fetchServiceJson,
  serviceBaseUrl,
  toolPayload,
  toolPayloadWithImage,
} from "./service.ts";

export const OBSERVATION_KINDS = [
  "artwork",
  "construction",
  "contours",
  "actual-size",
  "boundary-difference",
  "evaluation-board",
] as const;

export type ObservationKind = (typeof OBSERVATION_KINDS)[number];

export interface ObserveArgs {
  kind: ObservationKind;
  /** Revision hash whose design.render receipt names the observation. */
  revision: string;
}

export interface ObservationResult {
  kind: ObservationKind;
  revision: string;
  artifactId: string | null;
  diagnostics?: string[];
}

export interface ObserveViaSelectorArgs {
  selector: string;
  kind: ObservationKind;
  width: number;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

/**
 * Request observation generation for a selector + kind via the service, then
 * fetch the published PNG and return image content plus revision, measurements,
 * and artifact id. Renders through the service's Node design.render path.
 */
export async function observeViaSelector(args: ObserveViaSelectorArgs) {
  const selector = args.selector.trim();
  if (selector.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "selector is required",
      },
      true,
    );
  }
  if (!Number.isFinite(args.width) || args.width <= 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "width must be a positive number",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  // Local POST so HTTP 400 JSON `code` (e.g. observation_unavailable) is kept;
  // the shared client maps all 4xx to http_error without reading the body.
  const result = await postObservationGenerate({
    schemaVersion: 1,
    projectRoot,
    selector,
    kind: args.kind,
    width: Math.trunc(args.width),
  });

  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        selector,
        kind: args.kind,
        width: args.width,
      },
      true,
    );
  }

  const data =
    result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : null;

  if (data === null || data.ok === false) {
    return toolPayload(
      {
        ok: false,
        code:
          typeof data?.code === "string" ? data.code : "http_error",
        error:
          typeof data?.error === "string"
            ? data.error
            : "observation generate failed",
        selector,
        kind: args.kind,
        width: args.width,
        ...(data ?? {}),
      },
      true,
    );
  }

  const artifactSha256 = readArtifactDigest(data);
  const revisionHash =
    typeof data.revisionHash === "string" ? data.revisionHash : undefined;
  const measurements = Array.isArray(data.measurements)
    ? data.measurements
    : [];

  if (artifactSha256 === null) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "observation generate did not return artifactSha256",
        selector,
        kind: args.kind,
        width: args.width,
        ...data,
      },
      true,
    );
  }

  const bytesResult = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(artifactSha256)}`,
  );
  if (!bytesResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: bytesResult.code,
        error: bytesResult.error,
        selector,
        kind: args.kind,
        width: args.width,
        artifactSha256,
        artifactId: artifactSha256,
        revisionHash,
        measurements,
      },
      true,
    );
  }

  const payload: Record<string, unknown> = {
    ok: true,
    schemaVersion: data.schemaVersion ?? 1,
    selector,
    kind: args.kind,
    width: args.width,
    artifactSha256,
    artifactId: artifactSha256,
    revisionHash,
    revision: revisionHash,
    measurements,
  };

  if (isPngMediaType(bytesResult.mediaType) || isPngBytes(bytesResult.bytes)) {
    return toolPayloadWithImage(payload, {
      data: bytesToBase64(bytesResult.bytes),
      mimeType: "image/png",
    });
  }

  return toolPayload({
    ...payload,
    diagnostics: ["observation_not_png"],
    mediaType: bytesResult.mediaType,
  });
}

function readArtifactDigest(data: Record<string, unknown>): string | null {
  if (typeof data.artifactSha256 === "string" && data.artifactSha256.length > 0) {
    return data.artifactSha256;
  }
  if (typeof data.artifactId === "string" && data.artifactId.length > 0) {
    return data.artifactId;
  }
  return null;
}

type ObservationGenerateResult =
  | { ok: true; data: unknown }
  | { ok: false; code: string; error: string };

/**
 * POST /api/v1/observations/generate, preserving JSON error `code` on 4xx.
 * Unavailable kinds must not fetch or attach a PNG.
 */
async function postObservationGenerate(
  body: unknown,
): Promise<ObservationGenerateResult> {
  const url = `${serviceBaseUrl()}/api/v1/observations/generate`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "service_unavailable", error: message };
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch (error) {
    if (!response.ok) {
      return {
        ok: false,
        code: "http_error",
        error: `HTTP ${response.status} from ${url}`,
      };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, code: "service_unavailable", error: message };
  }

  if (!response.ok) {
    const row =
      parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    return {
      ok: false,
      code: typeof row?.code === "string" ? row.code : "http_error",
      error:
        typeof row?.error === "string"
          ? row.error
          : `HTTP ${response.status} from ${url}`,
    };
  }

  return { ok: true, data: parsed };
}

/**
 * Resolve an observation for one revision + kind, then return PNG bytes when
 * the artifact is image/png. Does not scan unrelated job diagnostics or guess
 * from selector markers.
 */
export async function observeDesign(args: ObserveArgs) {
  const revision = args.revision.trim();
  if (revision.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "revision is required",
      },
      true,
    );
  }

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

  const artifactId = findRevisionObservationArtifact(jobsResult.data, revision, args.kind);
  if (artifactId === null) {
    const payload: ObservationResult = {
      kind: args.kind,
      revision,
      artifactId: null,
      diagnostics: ["observation_not_rendered"],
    };
    return toolPayload(payload);
  }

  const bytesResult = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(artifactId)}`,
  );
  if (!bytesResult.ok) {
    return toolPayload(
      {
        ok: false,
        code: bytesResult.code,
        error: bytesResult.error,
        kind: args.kind,
        revision,
        artifactId,
      },
      true,
    );
  }

  const payload: ObservationResult = {
    kind: args.kind,
    revision,
    artifactId,
  };

  if (isPngMediaType(bytesResult.mediaType) || isPngBytes(bytesResult.bytes)) {
    return toolPayloadWithImage({ ...payload }, {
      data: bytesToBase64(bytesResult.bytes),
      mimeType: "image/png",
    });
  }

  return toolPayload({
    ...payload,
    diagnostics: ["observation_not_png"],
    mediaType: bytesResult.mediaType,
  });
}

function findRevisionObservationArtifact(
  data: unknown,
  revision: string,
  kind: ObservationKind,
): string | null {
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
    if (!receiptMatchesRevision(row.receipt, marker)) {
      continue;
    }
    const fromReceipt = artifactIdFromReceipt(row.receipt, kind);
    if (fromReceipt !== null) {
      return fromReceipt;
    }
  }
  return null;
}

function receiptMatchesRevision(receipt: unknown, marker: string): boolean {
  if (receipt === null || typeof receipt !== "object") {
    return false;
  }
  const diagnostics = (receipt as { diagnostics?: unknown }).diagnostics;
  if (!Array.isArray(diagnostics)) {
    return false;
  }
  return diagnostics.some(
    (item) => typeof item === "string" && item === marker,
  );
}

function artifactIdFromReceipt(
  receipt: unknown,
  kind: ObservationKind,
): string | null {
  if (receipt === null || typeof receipt !== "object") {
    return null;
  }
  const outputs = (receipt as { outputs?: unknown }).outputs;
  if (!Array.isArray(outputs)) {
    return null;
  }

  if (kind === "artwork") {
    return pickArtworkArtifact(outputs);
  }
  if (kind === "construction") {
    return pickConstructionArtifact(outputs);
  }

  for (const output of outputs) {
    if (output === null || typeof output !== "object") {
      continue;
    }
    const id = (output as { id?: unknown }).id;
    const sha = (output as { sha256?: unknown }).sha256;
    if (typeof id !== "string" || typeof sha !== "string") {
      continue;
    }
    if (id === kind || id.endsWith(`/${kind}`) || id.startsWith(`${kind}:`)) {
      return sha;
    }
  }
  return null;
}

function pickArtworkArtifact(outputs: unknown[]): string | null {
  let svgFallback: string | null = null;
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
    const media =
      typeof row.mediaType === "string" ? row.mediaType.toLowerCase() : "";
    const id = typeof row.id === "string" ? row.id : "";
    if (media === "image/png" || id.includes("png")) {
      return row.sha256;
    }
    if (
      svgFallback === null &&
      (media.includes("svg") || id.includes("svg"))
    ) {
      svgFallback = row.sha256;
    }
  }
  return svgFallback;
}

function pickConstructionArtifact(outputs: unknown[]): string | null {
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
    const media =
      typeof row.mediaType === "string" ? row.mediaType.toLowerCase() : "";
    if (
      id.startsWith("construction:") ||
      id.includes("construction") ||
      (media === "application/json" && id.includes("construction"))
    ) {
      return row.sha256;
    }
  }
  return null;
}

function isPngMediaType(mediaType: string): boolean {
  return mediaType.toLowerCase().startsWith("image/png");
}

function isPngBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}
