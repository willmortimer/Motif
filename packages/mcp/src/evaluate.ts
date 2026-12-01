import { postServiceJson, toolPayload } from "./service.ts";

export type EvaluateMode = "engineering" | "perceptual" | "critique";

export interface EvaluateArgs {
  mode: EvaluateMode;
  revisionHash?: string;
  subjectId?: string;
  observation?: Record<string, unknown>;
  observationA?: Record<string, unknown>;
  observationB?: Record<string, unknown>;
  /** Caller-supplied critique text only. Motif does not generate critique. */
  summary?: string;
  observationId?: string;
}

/**
 * Call Motif evaluation checks / critique store. Critique text is caller-supplied.
 */
export async function evaluateViaService(args: EvaluateArgs) {
  if (args.mode === "engineering") {
    const revisionHash = args.revisionHash?.trim() ?? "";
    if (revisionHash.length === 0 || args.observation === undefined) {
      return toolPayload(
        {
          ok: false,
          code: "http_error",
          error: "evaluate engineering requires revisionHash and observation",
        },
        true,
      );
    }
    return postEvaluate("/api/v1/evaluate/engineering", {
      revisionHash,
      observation: args.observation,
    });
  }

  if (args.mode === "perceptual") {
    const revisionHash = args.revisionHash?.trim() ?? "";
    if (revisionHash.length === 0) {
      return toolPayload(
        {
          ok: false,
          code: "http_error",
          error: "evaluate perceptual requires revisionHash",
        },
        true,
      );
    }
    return postEvaluate("/api/v1/evaluate/perceptual", {
      revisionHash,
      ...(args.observationA !== undefined
        ? { observationA: args.observationA }
        : {}),
      ...(args.observationB !== undefined
        ? { observationB: args.observationB }
        : {}),
    });
  }

  const subjectId = args.subjectId?.trim() ?? "";
  const summary = args.summary?.trim() ?? "";
  const observationId = args.observationId?.trim() ?? "";
  if (subjectId.length === 0 || summary.length === 0 || observationId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          "evaluate critique requires subjectId, summary, and observationId (caller-supplied text only)",
      },
      true,
    );
  }
  return postEvaluate("/api/v1/evaluate/critique", {
    subjectId,
    summary,
    observationId,
  });
}

async function postEvaluate(path: string, body: Record<string, unknown>) {
  const result = await postServiceJson(path, body);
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
