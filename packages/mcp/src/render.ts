import { loadProject, resolveSelector } from "@motif/project";
import path from "node:path";

import {
  postServiceJson,
  toolPayload,
  waitForJob,
} from "./service.ts";

export interface RenderDesignArgs {
  root?: string;
  selector: string;
  format?: string;
  optimize?: boolean;
}

export async function renderDesignViaService(args: RenderDesignArgs) {
  const projectRoot = path.resolve(args.root ?? process.cwd());
  let width = 1;
  let height = 1;
  let projectId = path.basename(projectRoot) || "project";
  let resolvedArgs: Record<string, unknown> = {};
  try {
    const project = await loadProject(projectRoot);
    projectId = path.basename(project.root) || projectId;
    const matches = resolveSelector(project, args.selector).matches;
    if (matches.length === 1 && matches[0] !== undefined) {
      const match = matches[0];
      width = match.design.definition.canvas.width;
      height = match.design.definition.canvas.height;
      if (match.variant.args !== undefined) {
        resolvedArgs = { ...match.variant.args };
      }
    }
  } catch {
    // Service still validates selector; profile sizes fall back to 1x1.
  }

  const formats = (args.format ?? "svg")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const primary = formats[0] ?? "svg";

  const request = {
    schemaVersion: 1,
    projectId,
    operation: "design.render",
    inputs: [] as string[],
    parameters: {
      projectRoot,
      selector: args.selector,
      formats,
      optimize: args.optimize === true,
      // Always send resolvedArgs so the worker records revisionHash for observe.
      resolvedArgs,
    },
    profile: {
      schemaVersion: 1,
      id: "mcp-render",
      width,
      height,
      format: primary,
      background: null,
      renderer: "node",
      rendererVersion: "mcp",
    },
  };

  const created = await postServiceJson("/api/v1/operations", request);
  if (!created.ok) {
    return toolPayload(
      {
        ok: false,
        code: created.code,
        error: created.error,
      },
      true,
    );
  }

  const jobId = readJobId(created.data);
  if (jobId === null) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "design.render submit returned no job id",
      },
      true,
    );
  }

  const finished = await waitForJob(jobId);
  if (!finished.ok) {
    return toolPayload(
      {
        ok: false,
        code: finished.code,
        error: finished.error,
        jobId,
      },
      true,
    );
  }

  const job = finished.data;
  const receipt =
    job !== null && typeof job === "object"
      ? (job as { receipt?: unknown }).receipt
      : undefined;
  const state =
    job !== null && typeof job === "object"
      ? String((job as { state?: unknown }).state ?? "")
      : "";
  const artifactIds = artifactIdsFromReceipt(receipt);

  if (state !== "succeeded") {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: `design.render job ended in state ${state || "unknown"}`,
        jobId,
        receipt: receipt ?? null,
        artifactIds,
      },
      true,
    );
  }

  return toolPayload({
    ok: true,
    jobId,
    operation: "design.render",
    receipt: receipt ?? null,
    artifactIds,
  });
}

function readJobId(data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return null;
  }
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function artifactIdsFromReceipt(receipt: unknown): string[] {
  if (receipt === null || typeof receipt !== "object") {
    return [];
  }
  const outputs = (receipt as { outputs?: unknown }).outputs;
  if (!Array.isArray(outputs)) {
    return [];
  }
  const ids: string[] = [];
  for (const output of outputs) {
    if (output === null || typeof output !== "object") {
      continue;
    }
    const sha = (output as { sha256?: unknown }).sha256;
    if (typeof sha === "string" && sha.length > 0) {
      ids.push(sha);
    }
  }
  return ids;
}
