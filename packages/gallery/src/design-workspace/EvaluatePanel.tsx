import { useEffect, useMemo, useState, type ReactNode } from "react";

import { EmptyState } from "../components/Layout.tsx";
import {
  evaluationsByArea,
  fetchEvaluationsForSubject,
  revisionSubjectId,
  type EvaluationRecord,
} from "./evaluations.ts";

function EvaluateSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="m-0 text-[0.8rem] font-semibold tracking-[0.08em] text-paper-faint uppercase">
        {title}
      </h3>
      <div className="text-[0.9rem] text-paper-muted">{children}</div>
    </section>
  );
}

function RecordList({ records }: { records: readonly EvaluationRecord[] }) {
  if (records.length === 0) {
    return <p className="m-0">No stored records for this revision.</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {records.map((record) => (
        <li
          key={record.id}
          className="rounded-lg border border-line bg-ink-raised/40 px-2.5 py-2"
        >
          <p className="m-0 text-[0.85rem] text-paper">{record.summary}</p>
          <p className="m-0 mt-1 text-[0.75rem] text-paper-faint">
            <code>{record.id}</code>
            {record.gate ? " · gate" : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

export interface EvaluatePanelProps {
  selector: string;
  revisionHash: string | null;
}

export function EvaluatePanel({ selector, revisionHash }: EvaluatePanelProps) {
  const [records, setRecords] = useState<EvaluationRecord[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  const subjectId = useMemo(
    () => (revisionHash ? revisionSubjectId(revisionHash) : null),
    [revisionHash],
  );

  useEffect(() => {
    if (!subjectId) {
      setRecords(null);
      setLoadError(false);
      return;
    }
    const controller = new AbortController();
    setRecords(null);
    setLoadError(false);
    void fetchEvaluationsForSubject(subjectId, controller.signal)
      .then((loaded) => {
        setRecords(loaded);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setLoadError(true);
        setRecords([]);
      });
    return () => {
      controller.abort();
    };
  }, [subjectId]);

  const engineering = useMemo(
    () => (records ? evaluationsByArea(records, "engineering") : []),
    [records],
  );
  const perceptual = useMemo(
    () => (records ? evaluationsByArea(records, "perceptual") : []),
    [records],
  );
  const critique = useMemo(
    () => (records ? evaluationsByArea(records, "creative") : []),
    [records],
  );

  if (!revisionHash) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState message="No revision hash yet for this selector. Evaluation records load after the service reports a revision identity for the render on screen." />
        <p className="m-0 text-[0.85rem] text-paper-muted">
          Selector: <code>{selector}</code>
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-[0.8rem] text-paper-faint">
        Subject{" "}
        <code className="break-all text-paper-muted">{subjectId}</code>
      </p>
      {records === null ? (
        <p className="m-0 text-[0.85rem] text-paper-muted" role="status">
          Loading evaluation records…
        </p>
      ) : loadError ? (
        <EmptyState message="Could not load evaluation records for this revision." />
      ) : (
        <>
          <EvaluateSection title="Engineering">
            <RecordList records={engineering} />
          </EvaluateSection>
          <EvaluateSection title="Perceptual">
            <RecordList records={perceptual} />
          </EvaluateSection>
          <EvaluateSection title="Critique">
            <RecordList records={critique} />
          </EvaluateSection>
        </>
      )}
    </div>
  );
}