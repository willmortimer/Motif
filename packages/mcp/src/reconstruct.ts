import path from "node:path";

import {
  postServiceJson,
  toolPayload,
  waitForJob,
} from "./service.ts";

export interface ReconstructArgs {
  root?: string;
  referencePath: string;
  componentId?: string;
}

/**
 * Submit study.generate only. Never writes a design module (adopt is separate).
 */
export async function reconstructViaService(args: ReconstructArgs) {
  const projectRoot = path.resolve(args.root ?? process.cwd());
  const referencePath = args.referencePath.trim();
  if (referencePath.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "reconstruct requires referencePath",
      },
      true,
    );
  }
  if (referencePath.includes("://")) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "referencePath must be a local file path; URLs are not fetched",
      },
      true,
    );
  }

  const parameters: Record<string, string> = { referencePath };
  if (args.componentId !== undefined && args.componentId.trim().length > 0) {
    parameters.componentId = args.componentId.trim();
  }

  const request = {
    schemaVersion: 1,
    projectId: path.basename(projectRoot) || "project",
    operation: "study.generate",
    inputs: [] as string[],
    parameters,
    profile: {
      schemaVersion: 1,
      id: "mcp-study",
      width: 1,
      height: 1,
      format: "svg",
      background: null,
      renderer: "reconstruction",
      rendererVersion: "1",
    },
  };

  const created = await postServiceJson("/api/v1/operations", request);
  if (!created.ok) {
    return toolPayload(
      {
        ok: false,
        code: created.code,
        error: created.error,
        operation: "study.generate",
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
        error: "study.generate submit returned no job id",
        operation: "study.generate",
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
        operation: "study.generate",
      },
      true,
    );
  }

  const job = finished.data;
  const state =
    job !== null && typeof job === "object"
      ? String((job as { state?: unknown }).state ?? "")
      : "";
  const receipt =
    job !== null && typeof job === "object"
      ? (job as { receipt?: unknown }).receipt
      : null;

  return toolPayload({
    ok: state === "succeeded",
    operation: "study.generate",
    adopted: false,
    jobId,
    state,
    receipt,
  }, state !== "succeeded");
}

function readJobId(data: unknown): string | null {
  if (data === null || typeof data !== "object") {
    return null;
  }
  const id = (data as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}
