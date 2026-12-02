import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

export type ComparePurpose = "regression" | "identity" | "reference-fidelity";
export type CompareAlignment = "canvas" | "ink-bounds" | "explicit";

export interface CompareArtifactsArgs {
  leftArtifactId: string;
  rightArtifactId: string;
  purpose?: ComparePurpose;
  alignment?: CompareAlignment;
  background?: string;
  resolution?: number;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
  /**
   * Extra caller fields. Any pixel / rgba / raster array input is rejected
   * before the service is contacted.
   */
  [key: string]: unknown;
}

const PIXEL_ARRAY_KEY =
  /^(pixels?|rgba|raster|left|right|leftpixels?|rightpixels?|pixelarray|rasterarray)$/i;

/**
 * True when a compare argument is a nested pixel / rgba / raster array.
 * Artifact-id compare must never accept these as MCP inputs.
 */
export function containsPixelArrayInput(
  args: Record<string, unknown>,
): string | null {
  for (const [key, value] of Object.entries(args)) {
    if (PIXEL_ARRAY_KEY.test(key) && value !== undefined) {
      return key;
    }
    if (
      (key === "left" || key === "right" || /pixel|rgba|raster/i.test(key)) &&
      isNestedNumericArray(value)
    ) {
      return key;
    }
  }
  return null;
}

function isNestedNumericArray(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) {
    return false;
  }
  const first = value[0];
  if (typeof first === "number") {
    return true;
  }
  if (!Array.isArray(first) || first.length === 0) {
    return false;
  }
  const second = first[0];
  if (typeof second === "number") {
    return true;
  }
  if (!Array.isArray(second)) {
    return false;
  }
  return second.length === 0 || typeof second[0] === "number";
}

/**
 * Compare two stored artifacts via POST /api/v1/compare/artifacts.
 * Returns visual metrics. Does not invent a preference or visual winner.
 * Rejects pixel / rgba / raster arrays before any HTTP request.
 */
export async function compareArtifacts(args: CompareArtifactsArgs) {
  const forbidden = containsPixelArrayInput(args as Record<string, unknown>);
  if (forbidden !== null) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          `compare_artifacts rejects pixel/rgba/raster array input (${forbidden}); ` +
          "pass leftArtifactId and rightArtifactId only",
      },
      true,
    );
  }

  const left = String(args.leftArtifactId ?? "").trim();
  const right = String(args.rightArtifactId ?? "").trim();
  if (left.length === 0 || right.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "compare_artifacts requires leftArtifactId and rightArtifactId",
      },
      true,
    );
  }

  const projectRoot = path.resolve(
    typeof args.root === "string" ? args.root : process.cwd(),
  );
  const result = await postServiceJson("/api/v1/compare/artifacts", {
    schemaVersion: 1,
    projectRoot,
    leftArtifactId: left,
    rightArtifactId: right,
    purpose: args.purpose ?? "identity",
    alignment: args.alignment ?? "canvas",
    background: args.background ?? "transparent",
    resolution: args.resolution ?? 64,
  });

  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        leftArtifactId: left,
        rightArtifactId: right,
      },
      true,
    );
  }

  const data =
    result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data };

  return toolPayload({
    ok: true,
    leftArtifactId: left,
    rightArtifactId: right,
    preference: null,
    ...data,
  });
}
