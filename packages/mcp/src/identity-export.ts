import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

export interface QualifyIdentityArgs {
  root?: string;
  identityId: string;
  policyId: string;
  parameters?: Record<string, unknown>;
}

export interface ExportIdentityArgs {
  root?: string;
  identityId: string;
  profile?: string;
}

/**
 * POST /api/v1/identity/qualify. Checks approved roles on the identity definition.
 */
export async function qualifyIdentityViaService(args: QualifyIdentityArgs) {
  const identityId = args.identityId.trim();
  const policyId = args.policyId.trim();
  if (identityId.length === 0 || policyId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "qualify_identity requires identityId and policyId",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const body: Record<string, unknown> = {
    projectRoot,
    identityId,
    policyId,
  };
  if (args.parameters !== undefined) {
    body.parameters = args.parameters;
  }

  const result = await postServiceJson("/api/v1/identity/qualify", body);
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        operation: "identity.qualify",
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    operation: "identity.qualify",
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { receipt: result.data }),
  });
}

/**
 * POST /api/v1/identity/export. Publishes approved role artifacts.
 */
export async function exportIdentityViaService(args: ExportIdentityArgs) {
  const identityId = args.identityId.trim();
  if (identityId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "export_identity requires identityId",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const body: Record<string, unknown> = {
    projectRoot,
    identityId,
  };
  if (args.profile !== undefined && args.profile.trim().length > 0) {
    body.profile = args.profile.trim();
  }

  const result = await postServiceJson("/api/v1/identity/export", body);
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        operation: "identity.export",
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    operation: "identity.export",
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}
