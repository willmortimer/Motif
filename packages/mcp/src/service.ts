/** Loopback Motif service client. Never spawns the motif CLI. */

export const DEFAULT_SERVICE_URL = "http://127.0.0.1:4781";

export interface ServiceError {
  ok: false;
  code: "service_unavailable" | "not_found" | "http_error";
  error: string;
}

export function serviceBaseUrl(): string {
  const raw = process.env.MOTIF_SERVICE_URL;
  if (raw !== undefined && raw.trim().length > 0) {
    return raw.replace(/\/$/, "");
  }
  return DEFAULT_SERVICE_URL;
}

export async function fetchServiceJson(
  path: string,
): Promise<{ ok: true; data: unknown } | ServiceError> {
  const url = `${serviceBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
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
  try {
    return { ok: true, data: await response.json() };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      code: "service_unavailable",
      error: message,
    };
  }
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
