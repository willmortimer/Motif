/** Stage names for ``study.generate`` (matches motif_server.reconstruction.study). */
export const STUDY_GENERATE_STAGES = [
  "import",
  "prepare",
  "segment",
  "trace",
  "infer",
  "construct",
  "inspect",
  "publish",
] as const;

export type StudyGenerateStage = (typeof STUDY_GENERATE_STAGES)[number];

export interface StudySegmentNotes {
  /** Hex colors extracted after segment (when available). */
  readonly palette?: readonly string[];
  /** Human-readable mask / component labels (when available). */
  readonly maskLabels?: readonly string[];
  /** Candidate ids produced by generate (when available). */
  readonly candidateIds?: readonly string[];
}

export interface ReconstructionStudy {
  readonly id: string;
  readonly label: string;
  readonly objectUrl: string;
  /** Stages that have actually completed for this study, in pipeline order. */
  readonly stages: readonly StudyGenerateStage[];
  readonly segmentNotes?: StudySegmentNotes;
  readonly pixelWidth?: number;
  readonly pixelHeight?: number;
}

export interface StudyStageRow {
  readonly name: StudyGenerateStage;
  readonly status: "completed" | "pending";
}

let studyIdCounter = 0;

function nextStudyId(): string {
  studyIdCounter += 1;
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `study-${crypto.randomUUID()}`;
  }
  return `study-${Date.now()}-${studyIdCounter}`;
}

function studyLabelFromFile(file: File): string {
  const trimmed = file.name.trim();
  return trimmed.length > 0 ? trimmed : "Imported image";
}

/** Local import only — records ``import``; does not call the reconstruction service. */
export function createStudyFromLocalFile(
  file: File,
  objectUrl: string,
): ReconstructionStudy {
  return {
    id: nextStudyId(),
    label: studyLabelFromFile(file),
    objectUrl,
    stages: ["import"],
  };
}

/** Append a branched study; earlier studies remain in the list. */
export function appendStudy(
  studies: readonly ReconstructionStudy[],
  study: ReconstructionStudy,
): ReconstructionStudy[] {
  return [...studies, study];
}

export function stageHistoryRows(
  study: ReconstructionStudy,
): readonly StudyStageRow[] {
  const completed = new Set<string>(study.stages);
  return STUDY_GENERATE_STAGES.map((name) => ({
    name,
    status: completed.has(name) ? "completed" : "pending",
  }));
}

export function findStudyById(
  studies: readonly ReconstructionStudy[],
  studyId: string | null,
): ReconstructionStudy | undefined {
  if (studyId === null) {
    return undefined;
  }
  return studies.find((entry) => entry.id === studyId);
}

export function updateStudyDimensions(
  studies: readonly ReconstructionStudy[],
  studyId: string,
  pixelWidth: number,
  pixelHeight: number,
): ReconstructionStudy[] {
  return studies.map((entry) =>
    entry.id === studyId
      ? { ...entry, pixelWidth, pixelHeight }
      : entry,
  );
}