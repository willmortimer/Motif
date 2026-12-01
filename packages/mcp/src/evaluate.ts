import path from "node:path";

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
  /** Optional project root for /api/v1/compare when rasters are present. */
  root?: string;
  purpose?: "regression" | "identity";
  alignment?: string;
  background?: string;
  renderer?: string;
  /** HxWx4 uint8 nested lists for optional evaluation.compare submission. */
  left?: number[][][];
  right?: number[][][];
}

/**
 * Call Motif evaluation checks / critique store. Critique text is caller-supplied.
 * When left/right rasters are present, POSTs /api/v1/compare (no critique generation).
 */
export async function evaluateViaService(args: EvaluateArgs) {
  if (args.left !== undefined && args.right !== undefined) {
    return postCompare(args);
  }

  const mode = args.mode;
  if (mode === undefined) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          "evaluate requires mode, or left and right rasters for evaluation.compare",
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

async function postCompare(args: EvaluateArgs) {
  const purpose = args.purpose;
  const alignment = args.alignment?.trim() ?? "";
  const background = args.background?.trim() ?? "";
  const renderer = args.renderer?.trim() ?? "";
  if (
    purpose !== "regression" &&
    purpose !== "identity"
  ) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          "evaluate compare requires purpose \"regression\" or \"identity\" with rasters",
      },
      true,
    );
  }
  if (alignment.length === 0 || background.length === 0 || renderer.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error:
          "evaluate compare requires alignment, background, and renderer with rasters",
      },
      true,
    );
  }

  const projectRoot = path.resolve(args.root ?? process.cwd());
  return postEvaluate("/api/v1/compare", {
    projectRoot,
    purpose,
    alignment,
    background,
    renderer,
    left: args.left,
    right: args.right,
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
