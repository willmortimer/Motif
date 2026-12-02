import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

export interface ReferencePackArgs {
  /** Path to the reference pack YAML (relative to project root or absolute). */
  path: string;
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

export interface ListReferencesArgs {
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

/**
 * Read a reference pack via POST /api/v1/references/pack.
 */
export async function readReferencePack(args: ReferencePackArgs) {
  const packPath = args.path.trim();
  if (packPath.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "reference_pack requires path",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  const result = await postServiceJson("/api/v1/references/pack", {
    projectRoot,
    path: packPath,
  });

  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        path: packPath,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    path: packPath,
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}

/**
 * List registered references via POST /api/v1/references/list.
 */
export async function listReferences(args: ListReferencesArgs = {}) {
  const projectRoot = path.resolve(args.root ?? process.cwd());
  const result = await postServiceJson("/api/v1/references/list", {
    projectRoot,
  });

  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}
