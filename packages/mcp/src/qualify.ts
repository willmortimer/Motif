import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

export interface QualifyArtifactArgs {
  root?: string;
  artifactSha256: string;
  policyId: string;
  parameters?: Record<string, unknown>;
}

/**
 * POST /api/v1/qualify. Independent of validate_artifact receipt lookup.
 */
export async function qualifyArtifact(args: QualifyArtifactArgs) {
  const artifactSha256 = args.artifactSha256.trim();
  const policyId = args.policyId.trim();
  if (artifactSha256.length === 0 || policyId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "qualify_artifact requires artifactSha256 and policyId",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const body: Record<string, unknown> = {
    projectRoot,
    artifactSha256,
    policyId,
  };
  if (args.parameters !== undefined) {
    body.parameters = args.parameters;
  }

  const result = await postServiceJson("/api/v1/qualify", body);
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        operation: "artifact.qualify",
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    operation: "artifact.qualify",
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { receipt: result.data }),
  });
}
