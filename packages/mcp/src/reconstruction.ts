import { fetchServiceJson, toolPayload } from "./service.ts";

export interface ReconstructionReceiptArgs {
  studyId: string;
}

export async function getReconstructionReceipt(args: ReconstructionReceiptArgs) {
  const path = `/api/v1/studies/${encodeURIComponent(args.studyId)}/receipt`;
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
