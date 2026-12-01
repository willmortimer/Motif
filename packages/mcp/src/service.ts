/** Loopback Motif service client. Never spawns the motif CLI. */

export const DEFAULT_SERVICE_URL = "http://127.0.0.1:4781";

export interface ServiceError {
  ok: false;
  code: "service_unavailable" | "not_found" | "http_error" | "not_implemented";
  error: string;
}

export type ServiceJsonResult =
  | { ok: true; data: unknown; status: number }
  | ServiceError;

export type ServiceBytesResult =
  | { ok: true; bytes: Uint8Array; mediaType: string }
  | ServiceError;

export function serviceBaseUrl(): string {
  const raw = process.env.MOTIF_SERVICE_URL;
  if (raw !== undefined && raw.trim().length > 0) {
    return raw.replace(/\/$/, "");
  }
  return DEFAULT_SERVICE_URL;
}

function resolveUrl(path: string): string {
  return `${serviceBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

function toServiceError(
  response: Response,
  url: string,
): ServiceError {
  if (response.status === 404) {
    return {
      ok: false,
      code: "not_found",
      error: `HTTP 404 from ${url}`,
    };
  }
  if (response.status >= 500) {
    return {
      ok: false,
      code: "service_unavailable",
      error: `HTTP ${response.status} from ${url}`,
    };
  }
  return {
    ok: false,
    code: "http_error",
    error: `HTTP ${response.status} from ${url}`,
  };
}

export async function fetchServiceJson(
  path: string,
  init?: RequestInit,
): Promise<ServiceJsonResult> {
  const url = resolveUrl(path);
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "service_unavailable",
      error: message,
    };
  }
  if (!response.ok) {
    return toServiceError(response, url);
  }
  try {
    return { ok: true, data: await response.json(), status: response.status };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "service_unavailable",
      error: message,
    };
  }
}

export async function fetchServiceBytes(
  path: string,
): Promise<ServiceBytesResult> {
  const url = resolveUrl(path);
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "service_unavailable",
      error: message,
    };
  }
  if (!response.ok) {
    return toServiceError(response, url);
  }
  try {
    const buffer = await response.arrayBuffer();
    return {
      ok: true,
      bytes: new Uint8Array(buffer),
      mediaType: response.headers.get("content-type") ?? "application/octet-stream",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "service_unavailable",
      error: message,
    };
  }
}

export async function postServiceJson(
  path: string,
  body: unknown,
): Promise<ServiceJsonResult> {
  return fetchServiceJson(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const TERMINAL_JOB_STATES = new Set(["succeeded", "failed", "cancelled"]);
const JOB_POLL_MS = 200;
const JOB_TIMEOUT_MS = 120_000;

export async function waitForJob(
  jobId: string,
  options: { timeoutMs?: number } = {},
): Promise<ServiceJsonResult> {
  const timeoutMs = options.timeoutMs ?? JOB_TIMEOUT_MS;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const result = await fetchServiceJson(
      `/api/v1/jobs/${encodeURIComponent(jobId)}`,
    );
    if (!result.ok) {
      return result;
    }
    const state =
      result.data !== null &&
      typeof result.data === "object" &&
      "state" in result.data
        ? String((result.data as { state?: unknown }).state)
        : "";
    if (TERMINAL_JOB_STATES.has(state)) {
      return result;
    }
    await sleep(JOB_POLL_MS);
  }
  return {
    ok: false,
    code: "http_error",
    error: `Job ${jobId} timed out after ${timeoutMs}ms`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function toolPayload(payload: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent:
      payload !== null && typeof payload === "object" && !Array.isArray(payload)
        ? (payload as Record<string, unknown>)
        : { value: payload },
  };
}

export function toolPayloadWithImage(
  payload: Record<string, unknown>,
  image: { data: string; mimeType: string },
  isError = false,
) {
  return {
    isError,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
      {
        type: "image" as const,
        data: image.data,
        mimeType: image.mimeType,
      },
    ],
    structuredContent: payload,
  };
}

export function notImplementedPayload(operation: string) {
  return toolPayload(
    {
      ok: false,
      code: "not_implemented",
      error: `${operation} is not implemented by the Motif service`,
    },
    true,
  );
}

export function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}
