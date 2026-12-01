import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@motif/ui";

import { ArtboardViewport, defaultViewBox } from "../artboard/index.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import {
  ActualSizeToggle,
  BackgroundToggle,
} from "../components/PreviewControls.tsx";
import {
  appendStudy,
  createStudyFromLocalFile,
  findStudyById,
  stageHistoryRows,
  STUDY_GENERATE_STAGES,
  updateStudyDimensions,
  type ReconstructionStudy,
} from "../references-workspace/studies.ts";
import type { GalleryReference, PreviewOptions } from "../types.ts";

interface ReferencesPageProps {
  references: readonly GalleryReference[] | undefined;
  preview: PreviewOptions;
  onPreviewChange: (next: PreviewOptions) => void;
}

const DROP_HINT =
  "Drop a local image file here, or choose one below. Files stay in the browser (object URLs only).";

function isImageFile(file: File): boolean {
  if (file.type.startsWith("image/")) {
    return true;
  }
  return /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(file.name);
}

function measureImage(
  objectUrl: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      resolve({
        width: image.naturalWidth || 1,
        height: image.naturalHeight || 1,
      });
    };
    image.onerror = () => {
      reject(new Error("Could not read image dimensions"));
    };
    image.src = objectUrl;
  });
}

function SegmentPanel({
  title,
  emptyMessage,
  children,
}: {
  title: string;
  emptyMessage: string;
  children: ReactNode | null;
}) {
  const hasContent =
    children !== null &&
    children !== undefined &&
    children !== false &&
    !(Array.isArray(children) && children.length === 0);

  return (
    <section className="rounded-[14px] border border-line bg-surface p-3">
      <h3 className="m-0 mb-2 text-[0.9rem] font-medium">{title}</h3>
      {hasContent ? (
        children
      ) : (
        <p className="m-0 text-[0.8125rem] leading-snug text-paper-muted">
          {emptyMessage}
        </p>
      )}
    </section>
  );
}

export function ReferencesPage({
  references,
  preview,
  onPreviewChange,
}: ReferencesPageProps) {
  const projectRefs = references ?? [];
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<readonly string[]>([]);

  const [studies, setStudies] = useState<readonly ReconstructionStudy[]>([]);
  const [selectedStudyId, setSelectedStudyId] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const selectedStudy = findStudyById(studies, selectedStudyId);

  const registerObjectUrl = useCallback((url: string) => {
    objectUrlsRef.current = [...objectUrlsRef.current, url];
  }, []);

  const branchFromFile = useCallback(
    (file: File) => {
      if (!isImageFile(file)) {
        setImportError("Choose a local image file.");
        return;
      }
      setImportError(null);
      const objectUrl = URL.createObjectURL(file);
      registerObjectUrl(objectUrl);
      const study = createStudyFromLocalFile(file, objectUrl);
      setStudies((current) => appendStudy(current, study));
      setSelectedStudyId(study.id);
      void measureImage(objectUrl)
        .then(({ width, height }) => {
          setStudies((current) =>
            updateStudyDimensions(current, study.id, width, height),
          );
        })
        .catch(() => {
          setStudies((current) =>
            updateStudyDimensions(current, study.id, 512, 512),
          );
        });
    },
    [registerObjectUrl],
  );

  const onFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (file) {
      branchFromFile(file);
    }
    event.currentTarget.value = "";
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(true);
  };

  const onDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    const file = event.dataTransfer.files[0];
    if (file) {
      branchFromFile(file);
    }
  };

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const stageRows = selectedStudy ? stageHistoryRows(selectedStudy) : [];
  const notes = selectedStudy?.segmentNotes;
  const pixelWidth = selectedStudy?.pixelWidth ?? 512;
  const pixelHeight = selectedStudy?.pixelHeight ?? 512;
  const viewBox = defaultViewBox(pixelWidth, pixelHeight);

  return (
    <Layout
      title="References"
      subtitle="Import workspace for reconstruction studies"
      breadcrumbs={[{ label: "References" }]}
      controls={
        <div className="flex flex-col gap-3">
          <BackgroundToggle
            background={preview.background}
            customColor={preview.customColor}
            onBackgroundChange={(background) =>
              onPreviewChange({ ...preview, background })
            }
            onCustomColorChange={(customColor) =>
              onPreviewChange({ ...preview, customColor })
            }
          />
          <ActualSizeToggle
            actualSize={preview.actualSize}
            onChange={(actualSize) =>
              onPreviewChange({ ...preview, actualSize })
            }
          />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(220px,260px)_minmax(0,1fr)_minmax(220px,280px)]">
        <aside className="grid gap-3 content-start">
          <ImportDropSection
            inputId={inputId}
            dragActive={dragActive}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            fileInputRef={fileInputRef}
            onFileInput={onFileInput}
            importError={importError}
          />

          <section className="rounded-[14px] border border-line bg-surface p-3">
            <h2 className="m-0 mb-2 text-[0.9rem] font-medium">Studies</h2>
            {studies.length === 0 ? (
              <p className="m-0 text-[0.8125rem] text-paper-muted">
                No studies yet. Import an image to start the first branch.
              </p>
            ) : (
              <ul className="m-0 grid list-none gap-1.5 p-0">
                {studies.map((study) => {
                  const active = study.id === selectedStudyId;
                  return (
                    <li key={study.id}>
                      <button
                        type="button"
                        className={[
                          "w-full rounded-lg border px-2.5 py-2 text-left text-[0.8125rem]",
                          active
                            ? "border-accent bg-ink-raised text-paper"
                            : "border-line bg-transparent text-paper-muted hover:border-paper-muted/40 hover:text-paper",
                        ].join(" ")}
                        onClick={() => setSelectedStudyId(study.id)}
                      >
                        <span className="block truncate font-mono text-[0.78rem]">
                          {study.id}
                        </span>
                        <span className="block truncate">{study.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {projectRefs.length > 0 ? (
            <section className="rounded-[14px] border border-line bg-surface p-3">
              <h2 className="m-0 mb-2 text-[0.9rem] font-medium">
                Project references
              </h2>
              <ul className="m-0 grid list-none gap-1.5 p-0 text-[0.8125rem] text-paper-muted">
                {projectRefs.map((entry) => (
                  <li key={entry.id}>
                    <strong className="font-mono text-paper">{entry.id}</strong>
                    {entry.title ? (
                      <span className="ml-1.5">{entry.title}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>

        <section className="grid min-h-[360px] gap-2">
          {selectedStudy ? (
            <>
              <h2 className="m-0 text-base">{selectedStudy.label}</h2>
              <ArtboardViewport
                src={selectedStudy.objectUrl}
                alt={selectedStudy.label}
                pixelWidth={pixelWidth}
                pixelHeight={pixelHeight}
                viewBox={viewBox}
                options={preview}
              />
              <p className="m-0 text-[0.8125rem] text-paper-muted">
                <code>{selectedStudy.id}</code> — local preview (
                {pixelWidth}×{pixelHeight})
              </p>
            </>
          ) : (
            <EmptyState message={DROP_HINT} />
          )}
        </section>

        <aside className="grid content-start gap-3">
          <section className="rounded-[14px] border border-line bg-surface p-3">
            <h2 className="m-0 mb-2 text-[0.9rem] font-medium">Stage history</h2>
            {!selectedStudy ? (
              <p className="m-0 text-[0.8125rem] text-paper-muted">
                Select a study to see which{" "}
                <code className="text-paper">study.generate</code> stages have
                run.
              </p>
            ) : (
              <ol className="m-0 grid list-none gap-1 p-0">
                {stageRows.map((row) => (
                  <li
                    key={row.name}
                    className="flex items-center justify-between gap-2 text-[0.8125rem]"
                  >
                    <span
                      className={
                        row.status === "completed"
                          ? "text-paper"
                          : "text-paper-muted"
                      }
                    >
                      {row.name}
                    </span>
                    <span
                      className={
                        row.status === "completed"
                          ? "rounded-md bg-accent/15 px-1.5 py-0.5 font-mono text-[0.72rem] text-accent"
                          : "font-mono text-[0.72rem] text-paper-muted"
                      }
                    >
                      {row.status === "completed" ? "done" : "—"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mb-0 mt-2 text-[0.75rem] leading-snug text-paper-muted">
              Pipeline order: {STUDY_GENERATE_STAGES.join(" → ")}. Only stages
              that actually ran are marked done.
            </p>
          </section>

          <SegmentPanel
            title="Palette"
            emptyMessage="No segment palette yet. Run segment through the service to extract swatches."
          >
            {notes?.palette && notes.palette.length > 0 ? (
              <ul className="m-0 flex flex-wrap gap-2 p-0 list-none">
                {notes.palette.map((hex) => (
                  <li key={hex} className="flex items-center gap-1.5 text-[0.75rem]">
                    <span
                      className="inline-block h-6 w-6 rounded-md border border-line"
                      style={{ backgroundColor: hex }}
                      aria-hidden
                    />
                    <code>{hex}</code>
                  </li>
                ))}
              </ul>
            ) : null}
          </SegmentPanel>

          <SegmentPanel
            title="Masks"
            emptyMessage="No mask labels yet. Component labels appear after a segment result is available."
          >
            {notes?.maskLabels && notes.maskLabels.length > 0 ? (
              <ul className="m-0 grid list-disc gap-1 pl-4 text-[0.8125rem] text-paper">
                {notes.maskLabels.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            ) : null}
          </SegmentPanel>

          <SegmentPanel
            title="Candidates"
            emptyMessage="No candidates yet. study.generate publishes candidate ids when the pipeline completes segment and later stages."
          >
            {notes?.candidateIds && notes.candidateIds.length > 0 ? (
              <ul className="m-0 grid list-none gap-1 p-0 font-mono text-[0.78rem]">
                {notes.candidateIds.map((id) => (
                  <li
                    key={id}
                    className="rounded-md border border-line bg-ink-raised px-2 py-1"
                  >
                    {id}
                  </li>
                ))}
              </ul>
            ) : null}
          </SegmentPanel>
        </aside>
      </div>
    </Layout>
  );
}

function ImportDropSection({
  inputId,
  dragActive,
  onDragOver,
  onDragLeave,
  onDrop,
  fileInputRef,
  onFileInput,
  importError,
}: {
  inputId: string;
  dragActive: boolean;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileInput: (event: ChangeEvent<HTMLInputElement>) => void;
  importError: string | null;
}) {
  return (
    <section className="rounded-[14px] border border-line bg-surface p-3">
      <ImportDropTarget
        inputId={inputId}
        dragActive={dragActive}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        fileInputRef={fileInputRef}
        onFileInput={onFileInput}
      />
      {importError ? (
        <p className="mb-0 mt-2 text-[0.8125rem] text-amber-100" role="status">
          {importError}
        </p>
      ) : null}
    </section>
  );
}

function ImportDropTarget({
  inputId,
  dragActive,
  onDragOver,
  onDragLeave,
  onDrop,
  fileInputRef,
  onFileInput,
}: {
  inputId: string;
  dragActive: boolean;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileInput: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <div
      className={[
        "grid gap-3 rounded-[10px] border border-dashed p-4 transition-colors",
        dragActive ? "border-accent bg-accent/5" : "border-line",
      ].join(" ")}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <p className="m-0 text-[0.8125rem] text-paper-muted">{DROP_HINT}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <input
          ref={fileInputRef}
          id={inputId}
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={onFileInput}
        />
        <Button
          type="button"
          tone="accent"
          onClick={() => fileInputRef.current?.click()}
        >
          Branch new study…
        </Button>
      </div>
    </div>
  );
}