import { useMemo, useState } from "react";
import { Button } from "@motif/ui";

import { buildSelector } from "./api.ts";
import { artifactUrl, runOpticalStudy } from "./service-v1.ts";
import type { GalleryDesign, OpticalStudyResponse } from "./types.ts";

const DEFAULT_STOPS = [16, 24, 32, 48, 64] as const;

interface OpticalStudyBoardProps {
  projectRoot: string;
  designs: readonly GalleryDesign[];
}

export function OpticalStudyBoard({
  projectRoot,
  designs,
}: OpticalStudyBoardProps) {
  const [designId, setDesignId] = useState(() => designs[0]?.id ?? "");
  const [parameter, setParameter] = useState("size");
  const [stopsText, setStopsText] = useState(DEFAULT_STOPS.join(", "));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [study, setStudy] = useState<OpticalStudyResponse | null>(null);

  const selectedDesign = useMemo(
    () => designs.find((entry) => entry.id === designId),
    [designId, designs],
  );

  const numericParameters = useMemo(() => {
    if (!selectedDesign) {
      return [] as string[];
    }
    const names = new Set<string>();
    for (const [key, value] of Object.entries(selectedDesign.args ?? {})) {
      if (typeof value === "number") {
        names.add(key);
      }
    }
    for (const variant of selectedDesign.variants) {
      for (const [key, value] of Object.entries(variant.args ?? {})) {
        if (typeof value === "number") {
          names.add(key);
        }
      }
    }
    return [...names].sort();
  }, [selectedDesign]);

  const onRun = async () => {
    if (!designId.trim()) {
      setError("Choose a design.");
      return;
    }
    const variantId = selectedDesign?.variants[0]?.id;
    if (!variantId) {
      setError("Choose a design with a variant.");
      return;
    }
    const stops = parseStops(stopsText);
    if (stops.length === 0) {
      setError("Enter at least one numeric stop.");
      return;
    }
    const selector = buildSelector(designId, variantId);
    setLoading(true);
    setError(null);
    setStudy(null);
    try {
      const response = await runOpticalStudy({
        projectRoot,
        selector,
        parameter: parameter.trim() || "size",
        stops,
        size: selectedDesign?.canvas.width ?? 256,
      });
      setStudy(response);
    } catch (runError) {
      const message =
        runError instanceof Error ? runError.message : String(runError);
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="grid gap-4 rounded-[14px] border border-line bg-surface p-4">
      <header className="grid gap-1">
        <h2 className="m-0 text-[0.95rem] font-medium">Optical study board</h2>
        <p className="m-0 text-[0.8125rem] text-paper-muted">
          Runs <code className="text-paper">optical.study</code> on the service
          and renders a contact sheet from published stop artifacts.
        </p>
      </header>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-[0.8125rem]">
          <span className="text-paper-muted">Design</span>
          <select
            className="rounded-lg border border-line bg-ink-raised px-2 py-1.5 font-mono text-[0.78rem]"
            value={designId}
            onChange={(event) => setDesignId(event.currentTarget.value)}
          >
            {designs.map((design) => (
              <option key={design.id} value={design.id}>
                {design.id}
              </option>
            ))}
          </select>
        </label>

        <label className="grid gap-1 text-[0.8125rem]">
          <span className="text-paper-muted">Numeric parameter</span>
          <input
            list="optical-parameter-suggestions"
            className="rounded-lg border border-line bg-ink-raised px-2 py-1.5 font-mono text-[0.78rem]"
            value={parameter}
            onChange={(event) => setParameter(event.currentTarget.value)}
          />
          <datalist id="optical-parameter-suggestions">
            {numericParameters.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>

        <label className="grid gap-1 text-[0.8125rem] md:col-span-2">
          <span className="text-paper-muted">Stops (sizes)</span>
          <input
            className="rounded-lg border border-line bg-ink-raised px-2 py-1.5 font-mono text-[0.78rem]"
            value={stopsText}
            onChange={(event) => setStopsText(event.currentTarget.value)}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" tone="accent" disabled={loading} onClick={() => void onRun()}>
          {loading ? "Running study…" : "Run optical study"}
        </Button>
        {selectedDesign && selectedDesign.variants[0] ? (
          <span className="font-mono text-[0.72rem] text-paper-faint">
            selector {buildSelector(designId, selectedDesign.variants[0]!.id)}
          </span>
        ) : null}
      </div>

      {error ? (
        <p className="m-0 text-[0.8125rem] text-amber-100" role="alert">
          {error}
        </p>
      ) : null}

      {study ? <StudyResults study={study} parameter={study.parameter} /> : null}
    </section>
  );
}

function StudyResults({
  study,
  parameter,
}: {
  study: OpticalStudyResponse;
  parameter: string;
}) {
  const contactSheetId =
    study.contactSheetArtifactId !== undefined &&
    study.contactSheetArtifactId !== null &&
    study.contactSheetArtifactId.trim() !== ""
      ? study.contactSheetArtifactId
      : null;

  return (
    <div className="grid gap-4">
      {contactSheetId ? (
        <figure className="m-0 overflow-x-auto rounded-[10px] border border-line bg-ink-raised">
          <img
            src={artifactUrl(contactSheetId)}
            alt={`${parameter} study contact sheet`}
            className="block max-w-full bg-[repeating-conic-gradient(#80808022_0%_25%,transparent_0%_50%)] bg-size-[12px_12px]"
          />
          <figcaption className="border-t border-line px-2 py-1 font-mono text-[0.68rem] text-paper-muted">
            contact sheet · {contactSheetId.slice(0, 12)}…
          </figcaption>
        </figure>
      ) : (
        <p className="m-0 text-[0.8125rem] text-paper-muted">
          No published contact sheet (one or more stops were not PNG).
        </p>
      )}

      <div className="overflow-x-auto rounded-[10px] border border-line">
        <table className="w-full border-collapse text-left text-[0.78rem]">
          <thead>
            <tr className="border-b border-line bg-ink-raised text-paper-muted">
              <th className="px-2 py-1.5 font-medium">Stop</th>
              <th className="px-2 py-1.5 font-medium">Artifact</th>
              {measurementColumns(study).map((name) => (
                <th key={name} className="px-2 py-1.5 font-medium">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {study.stops.map((stop) => (
              <tr key={`row-${stop.artifactSha256}`} className="border-b border-line/70">
                <td className="px-2 py-1.5 font-mono">{String(stop.value)}</td>
                <td className="px-2 py-1.5 font-mono text-[0.68rem] text-paper-faint">
                  {stop.artifactSha256.slice(0, 12)}…
                </td>
                {measurementColumns(study).map((name) => {
                  const measurement = stop.measurements.find(
                    (entry) => entry.name === name,
                  );
                  return (
                    <td key={`${stop.artifactSha256}-${name}`} className="px-2 py-1.5">
                      {formatMeasurement(measurement)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function measurementColumns(study: OpticalStudyResponse): string[] {
  const names = new Set<string>();
  for (const stop of study.stops) {
    for (const entry of stop.measurements) {
      names.add(entry.name);
    }
  }
  return [...names].sort();
}

function formatMeasurement(
  measurement: OpticalStudyResponse["stops"][number]["measurements"][number] | undefined,
): string {
  if (!measurement) {
    return "—";
  }
  if (measurement.value === null || measurement.value === undefined) {
    return `— (${measurement.certainty})`;
  }
  const unit = measurement.unit ? ` ${measurement.unit}` : "";
  return `${measurement.value}${unit}`;
}

function parseStops(raw: string): number[] {
  return raw
    .split(/[,;\s]+/)
    .map((part) => Number.parseFloat(part.trim()))
    .filter((value) => Number.isFinite(value));
}