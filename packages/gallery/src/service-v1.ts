import type {
  OpticalStudyResponse,
  ServiceReferenceRecord,
} from "./types.ts";

function serviceV1Path(path: string): string {
  const envRecord =
    typeof import.meta !== "undefined" && typeof import.meta.env === "object"
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const fromEnv = envRecord?.MOTIF_SERVICE_URL;
  const base =
    fromEnv !== undefined && fromEnv.trim().length > 0
      ? fromEnv.replace(/\/$/, "")
      : typeof window !== "undefined"
        ? ""
        : "http://127.0.0.1:4781";
  return `${base}${path}`;
}

export function artifactUrl(sha256: string): string {
  return serviceV1Path(`/api/v1/artifacts/${encodeURIComponent(sha256)}`);
}

export interface ListReferencesResponse {
  schemaVersion?: number;
  references?: ServiceReferenceRecord[];
  operation?: string;
}

export async function listReferences(
  projectRoot: string,
): Promise<readonly ServiceReferenceRecord[]> {
  const response = await fetch(serviceV1Path("/api/v1/references/list"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projectRoot }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `reference.list failed (${response.status})`);
  }
  const body = (await response.json()) as ListReferencesResponse;
  return body.references ?? [];
}

export interface RegisterReferenceInput {
  projectRoot: string;
  id: string;
  role: string;
  importance: string;
  group?: string;
  description?: string;
  packId?: string | null;
  mediaType: string;
  bytesBase64: string;
}

export async function registerReference(
  input: RegisterReferenceInput,
): Promise<ServiceReferenceRecord> {
  const response = await fetch(serviceV1Path("/api/v1/references/register"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectRoot: input.projectRoot,
      id: input.id,
      role: input.role,
      importance: input.importance,
      group: input.group ?? "",
      description: input.description ?? "",
      packId: input.packId ?? null,
      mediaType: input.mediaType,
      bytesBase64: input.bytesBase64,
    }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `reference.register failed (${response.status})`);
  }
  return (await response.json()) as ServiceReferenceRecord;
}

export interface OpticalStudyRequest {
  projectRoot: string;
  /** Explicit ``design/variant`` selector; never a bare design id. */
  selector: string;
  parameter: string;
  stops: readonly (number | string)[];
  /** Profile pixel size for non-size parameter sweeps. */
  size: number;
}

export async function runOpticalStudy(
  input: OpticalStudyRequest,
): Promise<OpticalStudyResponse> {
  const response = await fetch(serviceV1Path("/api/v1/optical/study"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      projectRoot: input.projectRoot,
      selector: input.selector,
      parameter: input.parameter,
      stops: [...input.stops],
      size: input.size,
    }),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `optical.study failed (${response.status})`);
  }
  return (await response.json()) as OpticalStudyResponse;
}

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, offset + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    const slice = bytes.subarray(offset, offset + chunk);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}