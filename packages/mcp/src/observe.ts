import { fetchServiceJson, toolPayload } from "./service.ts";

export const OBSERVATION_KINDS = [
  "artwork",
  "construction",
  "contours",
  "actual-size",
  "boundary-difference",
  "evaluation-board",
] as const;

export type ObservationKind = (typeof OBSERVATION_KINDS)[number];

export interface ObserveArgs {
  kind: ObservationKind;
  selector?: string;
  jobId?: string;
}

export interface ObservationResult {
  kind: ObservationKind;
  artifactId: string | null;
  diagnostics?: string[];
}

export async function observeDesign(args: ObserveArgs) {
  const result = await fetchServiceJson("/api/v1/jobs");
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

  const artifactId = findObservationArtifact(result.data, args);
  const payload: ObservationResult =
    artifactId === null
      ? {
          kind: args.kind,
          artifactId: null,
          diagnostics: ["observation_not_rendered"],
        }
      : { kind: args.kind, artifactId };

  return toolPayload(payload);
}

function findObservationArtifact(
  data: unknown,
  args: ObserveArgs,
): string | null {
  if (data === null || typeof data !== "object") {
    return null;
  }
  const jobs = (data as { jobs?: unknown }).jobs;
  if (!Array.isArray(jobs)) {
    return null;
  }

  for (const job of jobs) {
    if (job === null || typeof job !== "object") {
      continue;
    }
    const row = job as {
      id?: unknown;
      state?: unknown;
      receipt?: unknown;
      request?: unknown;
    };
    if (args.jobId !== undefined && String(row.id) !== args.jobId) {
      continue;
    }
    if (row.state !== undefined && String(row.state) !== "succeeded") {
      continue;
    }
    if (
      args.selector !== undefined &&
      jobHasSelectorSignal(row) &&
      !jobMatchesSelector(row, args.selector)
    ) {
      continue;
    }
    const fromReceipt = artifactIdFromReceipt(row.receipt, args.kind);
    if (fromReceipt !== null) {
      return fromReceipt;
    }
  }
  return null;
}

function jobHasSelectorSignal(job: {
  request?: unknown;
  receipt?: unknown;
  diagnostics?: unknown;
}): boolean {
  if (job.request !== null && typeof job.request === "object") {
    return true;
  }
  const bags: unknown[] = [job.diagnostics];
  if (job.receipt !== null && typeof job.receipt === "object") {
    bags.push((job.receipt as { diagnostics?: unknown }).diagnostics);
  }
  for (const bag of bags) {
    if (
      Array.isArray(bag) &&
      bag.some(
        (item) => typeof item === "string" && item.includes("selector="),
      )
    ) {
      return true;
    }
  }
  return false;
}

function jobMatchesSelector(
  job: { request?: unknown; receipt?: unknown; diagnostics?: unknown },
  selector: string,
): boolean {
  const request = job.request;
  if (request !== null && typeof request === "object") {
    const parameters = (request as { parameters?: unknown }).parameters;
    if (parameters !== null && typeof parameters === "object") {
      const value = (parameters as { selector?: unknown }).selector;
      if (typeof value === "string" && value === selector) {
        return true;
      }
    }
    const inputs = (request as { inputs?: unknown }).inputs;
    if (Array.isArray(inputs) && inputs.includes(selector)) {
      return true;
    }
  }
  const marker = `selector=${selector}`;
  const bags: unknown[] = [job.diagnostics];
  if (job.receipt !== null && typeof job.receipt === "object") {
    bags.push((job.receipt as { diagnostics?: unknown }).diagnostics);
  }
  for (const bag of bags) {
    if (
      Array.isArray(bag) &&
      bag.some(
        (item) => typeof item === "string" && item.includes(marker),
      )
    ) {
      return true;
    }
  }
  return false;
}

function artifactIdFromReceipt(
  receipt: unknown,
  kind: ObservationKind,
): string | null {
  if (receipt === null || typeof receipt !== "object") {
    return null;
  }
  const outputs = (receipt as { outputs?: unknown }).outputs;
  if (!Array.isArray(outputs)) {
    return null;
  }
  for (const output of outputs) {
    if (output === null || typeof output !== "object") {
      continue;
    }
    const id = (output as { id?: unknown }).id;
    const sha = (output as { sha256?: unknown }).sha256;
    if (typeof id !== "string") {
      continue;
    }
    if (id === kind || id.endsWith(`/${kind}`) || id.startsWith(`${kind}:`)) {
      return typeof sha === "string" ? sha : id;
    }
  }
  const diagnostics = (receipt as { diagnostics?: unknown }).diagnostics;
  if (Array.isArray(diagnostics)) {
    const prefix = `observation.${kind}=`;
    for (const item of diagnostics) {
      if (typeof item === "string" && item.startsWith(prefix)) {
        const value = item.slice(prefix.length).trim();
        return value.length > 0 ? value : null;
      }
    }
  }
  return null;
}
