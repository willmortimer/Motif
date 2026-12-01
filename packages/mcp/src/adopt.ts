import { postServiceJson, toolPayload } from "./service.ts";

export interface AdoptArgs {
  studyId: string;
  candidateId: string;
  destination: string;
  expectedSourceDigest?: string;
}

/**
 * Call study adopt only when destination is provided. Never runs during generate.
 */
export async function adoptViaService(args: AdoptArgs) {
  const studyId = args.studyId.trim();
  const candidateId = args.candidateId.trim();
  const destination = args.destination.trim();
  if (studyId.length === 0 || candidateId.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "adopt requires studyId and candidateId",
      },
      true,
    );
  }
  if (destination.length === 0) {
    return toolPayload(
      {
        ok: false,
        code: "http_error",
        error: "adopt requires destination; generate never writes a design file",
      },
      true,
    );
  }

  const body: Record<string, string> = {
    candidateId,
    destination,
  };
  if (
    args.expectedSourceDigest !== undefined &&
    args.expectedSourceDigest.trim().length > 0
  ) {
    body.expectedSourceDigest = args.expectedSourceDigest.trim();
  }

  const result = await postServiceJson(
    `/api/v1/studies/${encodeURIComponent(studyId)}/adopt`,
    body,
  );
  if (!result.ok) {
    return toolPayload(
      {
        ok: false,
        code: result.code,
        error: result.error,
        operation: "study.adopt",
      },
      true,
    );
  }
  return toolPayload({
    ok: true,
    operation: "study.adopt",
    ...(result.data !== null &&
    typeof result.data === "object" &&
    !Array.isArray(result.data)
      ? (result.data as Record<string, unknown>)
      : { result: result.data }),
  });
}
