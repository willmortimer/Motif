export type EvaluationArea = "engineering" | "perceptual" | "creative";

export interface EvaluationRecord {
  schemaVersion: 1;
  id: string;
  subjectId: string;
  area: EvaluationArea;
  gate: boolean;
  summary: string;
}

export function revisionSubjectId(revisionHash: string): string {
  return `revision:${revisionHash}`;
}

export async function fetchEvaluationsForSubject(
  subjectId: string,
  signal?: AbortSignal,
): Promise<EvaluationRecord[]> {
  const params = new URLSearchParams({ subjectId });
  const response = await fetch(`/api/v1/evaluations?${params.toString()}`, {
    ...(signal !== undefined ? { signal } : {}),
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Evaluation list failed (${response.status})`);
  }
  const body = (await response.json()) as unknown;
  if (!Array.isArray(body)) {
    throw new Error("Evaluation list response was not an array");
  }
  return body as EvaluationRecord[];
}

export function evaluationsByArea(
  records: readonly EvaluationRecord[],
  area: EvaluationArea,
): EvaluationRecord[] {
  return records.filter((record) => record.area === area);
}