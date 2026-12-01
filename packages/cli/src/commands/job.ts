import { ExitCode } from "../exit-codes.ts";
import type { JobListFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";
import { serviceBaseUrl, SERVICE_PORT } from "../python-bin.ts";

interface JobListBody {
  jobs?: Array<{
    id?: string;
    operation?: string;
    state?: string;
    errorText?: string | null;
  }>;
}

export async function runJobList(flags: JobListFlags): Promise<void> {
  const port = flags.port ?? SERVICE_PORT;
  const baseUrl = serviceBaseUrl(port);
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/v1/jobs`, {
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new CliError(
      `Motif service is not running at ${baseUrl}. Start it with motif serve.`,
      ExitCode.Config,
    );
  }
  if (!response.ok) {
    throw new CliError(`motif job list failed (${response.status})`, ExitCode.Config);
  }
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text) as unknown;
  } catch {
    throw new CliError("Motif service returned non-JSON", ExitCode.Config);
  }
  if (flags.json) {
    writeJson(body);
    return;
  }
  const jobs = isRecord(body) && Array.isArray(body.jobs) ? (body as JobListBody).jobs ?? [] : [];
  if (jobs.length === 0) {
    writeLine("No jobs");
    return;
  }
  for (const job of jobs) {
    const id = job.id ?? "unknown";
    const operation = job.operation ?? "unknown";
    const state = job.state ?? "unknown";
    writeLine(`${id}  ${operation}  ${state}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
