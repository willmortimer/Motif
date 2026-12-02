import path from "node:path";

import { postServiceJson, toolPayload } from "./service.ts";

/** Known discover inventory HTTP paths, tried in order if present. */
const DISCOVER_HTTP_CANDIDATES = [
  "/api/v1/discover/inventory",
  "/api/v1/discover",
  "/api/v1/inventory",
] as const;

export interface DiscoverSummaryArgs {
  /** Project root for the service allowlist check. Defaults to cwd. */
  root?: string;
}

/**
 * Return a discover inventory summary when a small HTTP route exists.
 * If no discover route is mounted, returns a clear error pointing at
 * ``motif discover --json`` — MCP does not invent a filesystem scan.
 */
export async function discoverSummary(args: DiscoverSummaryArgs = {}) {
  const projectRoot = path.resolve(args.root ?? process.cwd());

  for (const route of DISCOVER_HTTP_CANDIDATES) {
    const result = await postServiceJson(route, { projectRoot });
    if (result.ok) {
      return toolPayload({
        ok: true,
        route,
        ...(result.data !== null &&
        typeof result.data === "object" &&
        !Array.isArray(result.data)
          ? (result.data as Record<string, unknown>)
          : { result: result.data }),
      });
    }
    // 404 / not_found → try the next candidate. Other failures still mean the
    // route exists but errored — surface that rather than inventing a scan.
    if (result.code !== "not_found") {
      return toolPayload(
        {
          ok: false,
          code: result.code,
          error: result.error,
          route,
        },
        true,
      );
    }
  }

  return toolPayload(
    {
      ok: false,
      code: "not_implemented",
      error:
        "discovery is a CLI command (motif discover --json); " +
        "no discover HTTP route is mounted on the Motif service",
    },
    true,
  );
}
