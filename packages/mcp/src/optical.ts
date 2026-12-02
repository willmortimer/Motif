import path from "node:path";

import {
  bytesToBase64,
  fetchServiceBytes,
  postServiceJson,
  toolPayload,
  toolPayloadWithImage,
} from "./service.ts";

export type OpticalAnalysisMode =
  | "alpha"
  | "luminance"
  | "color-region"
  | "named-component";

export interface OpticalMeasureArgs {
  artifactSha256: string;
  analysisMode?: OpticalAnalysisMode;
  background?: string;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

export interface OpticalStudyArgs {
  designId: string;
  parameter: string;
  stops?: Array<number>;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

/**
 * Measure optical properties of a stored PNG via POST /api/v1/optical/measure.
 * Does not accept nested RGBA arrays — pass an artifact sha256.
 */
export async function opticalMeasure(args: OpticalMeasureArgs) {
  const digest = args.artifactSha256.trim();
  if (digest.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "optical_measure requires artifactSha256",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const body: Record<string, unknown> = {
    projectRoot,
    artifactSha256: digest,
  };
  if (args.analysisMode !== undefined) {
    body.analysisMode = args.analysisMode;
  }
  if (args.background !== undefined) {
    body.background = args.background;
  }

  const result = await postServiceJson("/api/v1/optical/measure", body);
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        artifactSha256: digest,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    artifactSha256: digest,
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}

/**
 * Run an optical parameter study via POST /api/v1/optical/study.
 */
export async function opticalStudy(args: OpticalStudyArgs) {
  const designId = args.designId.trim();
  const parameter = args.parameter.trim();
  if (designId.length === 0 || parameter.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "optical_study requires designId and parameter",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const body: Record<string, unknown> = {
    projectRoot,
    designId,
    parameter,
  };
  if (args.stops !== undefined) {
    body.stops = args.stops;
  }

  const result = await postServiceJson("/api/v1/optical/study", body);
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        designId,
        parameter,
      },
      true,
    );
  }

  const record =
    result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data };

  const payload: Record<string, unknown> = {
    ok: true,
    designId,
    parameter,
    ...record,
  };

  const contactSheetArtifactId = record.contactSheetArtifactId;
  if (
    typeof contactSheetArtifactId !== "string" ||
    contactSheetArtifactId.trim() === ""
  ) {
    return toolPayload(payload);
  }

  const bytesResult = await fetchServiceBytes(
    `/api/v1/artifacts/${encodeURIComponent(contactSheetArtifactId)}`,
  );
  if (!bytesResult.ok) {
    return toolPayload(
      {
        ...payload,
        ok: false,
        code: bytesResult.code,
        error: bytesResult.error,
        contactSheetArtifactId,
      },
      true,
    );
  }

  return toolPayloadWithImage(payload, {
    data: bytesToBase64(bytesResult.bytes),
    mimeType: bytesResult.mediaType.includes("png")
      ? bytesResult.mediaType
      : "image/png",
  });
}
