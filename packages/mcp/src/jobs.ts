import { fetchServiceJson, toolPayload } from "./service.ts";

export interface JobsArgs {
  jobId?: string;
}

export async function listOrGetJobs(args: JobsArgs = {}) {
  const path =
    args.jobId !== undefined && args.jobId.trim().length > 0
      ? `/api/v1/jobs/${encodeURIComponent(args.jobId.trim())}`
      : "/api/v1/jobs";
  const result = await fetchServiceJson(path);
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
  return toolPayload(result.data);
}
