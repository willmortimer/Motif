import { postServiceJson, toolPayload } from "./service.ts";

export type EvaluateMode = "engineering" | "perceptual" | "critique";

export interface EvaluateArgs {
  mode?: EvaluateMode;
  revisionHash?: string;
  subjectId?: string;
  observation?: Record<string, unknown>;
  observationA?: Record<string, unknown>;
  observationB?: Record<string, unknown>;
  /** Caller-supplied critique text only. Motif does not generate critique. */
  summary?: string;
  observationId?: string;
  /** Optional project root (unused for checks; kept for call-site stability). */
  root?: string;
}

/**
 * Call Motif evaluation checks / critique store. Critique text is caller-supplied.
 * Does not accept left/right raster or RGBA arrays — use compare_artifacts.
 */
export async function evaluateViaService(args: EvaluateArgs) {
  const mode = args.mode;
  if (mode === undefined) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          "evaluate requires mode (engineering | perceptual | critique); " +
          "use compare_artifacts for artifact-id visual comparison",
      },
      true,
    );
  }

  if (mode === "engineering") {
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

  if (mode === "perceptual") {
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

async function postEvaluate(pathName: string, body: Record<string, unknown>) {
  const result = await postServiceJson(pathName, body);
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
