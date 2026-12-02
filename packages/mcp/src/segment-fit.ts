import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

export interface SegmentFitArgs {
  referenceId: string;
  contourId: string;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
  /**
   * Extra caller fields. Nested RGBA / pixel / point arrays are rejected
   * before the service is contacted.
   */
  [key: string]: unknown;
}

const REJECTED_ARRAY_KEY =
  /^(pixels?|rgba|raster|points?|pointarray|pixelarray|rasterarray)$/i;

/**
 * Fit geometric segments for a reference contour via POST /api/v1/segment-fit.
 * Accepts referenceId + contourId only — no nested RGBA or point arrays.
 */
export async function segmentFitByReference(args: SegmentFitArgs) {
  for (const [key, value] of Object.entries(args)) {
    if (REJECTED_ARRAY_KEY.test(key) && value !== undefined) {
      return toolPayload(
        {
          ok: false,
          code: "http_error",
          error:
            `segment_fit rejects nested array input (${key}); ` +
            "pass referenceId and contourId only",
        },
        true,
      );
    }
  }

  const referenceId = String(args.referenceId ?? "").trim();
  const contourId = String(args.contourId ?? "").trim();
  if (referenceId.length === 0 || contourId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "segment_fit requires referenceId and contourId",
      },
      true,
    );
  }

  const projectRoot = path.resolve(
    typeof args.root === "string" ? args.root : process.cwd(),
  );
  const result = await postServiceJson("/api/v1/segment-fit", {
    projectRoot,
    referenceId,
    contourId,
  });

  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        referenceId,
        contourId,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    referenceId,
    contourId,
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}
