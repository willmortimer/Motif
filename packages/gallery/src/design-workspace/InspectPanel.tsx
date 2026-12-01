import { useEffect, useState } from "react";

import { EmptyState } from "../components/Layout.tsx";
import type { InspectionGeometryOverlay } from "./geometry-overlays.ts";
import type { ObservedSvgSummary } from "./observed-svg.ts";
import { summarizeObservedSvg } from "./observed-svg.ts";
import type { GalleryDesign, GalleryVariant } from "../types.ts";

interface InspectPanelProps {
  design: GalleryDesign;
  variant: GalleryVariant | undefined;
  variantId: string;
  svgSrc: string;
  /** Resolved inspection geometry (root user space) when available from inspectSvg. */
  inspectionGeometry?: InspectionGeometryOverlay | undefined;
  onInspectionGeometry?: (
    geometry: InspectionGeometryOverlay | undefined,
  ) => void;
}

export function InspectPanel({
  design,
  variant,
  variantId,
  svgSrc,
  inspectionGeometry,
  onInspectionGeometry,
}: InspectPanelProps) {
  const [observed, setObserved] = useState<ObservedSvgSummary | null>(null);
  const [observedError, setObservedError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setObserved(null);
    setObservedError(false);
    onInspectionGeometry?.(undefined);
    void fetch(svgSrc)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`SVG fetch failed (${response.status})`);
        }
        return response.text();
      })
      .then((svg) => {
        if (cancelled) {
          return;
        }
        setObserved(summarizeObservedSvg(svg));
      })
      .catch(() => {
        if (!cancelled) {
          setObservedError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [onInspectionGeometry, svgSrc]);

  const sortedCounts = observed
    ? Object.entries(observed.elementCounts).sort(([a], [b]) => a.localeCompare(b))
    : [];

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="m-0 mb-2 text-[0.8rem] font-semibold uppercase tracking-wide text-paper-muted">
          Observed SVG
        </h3>
        {observedError ? (
          <EmptyState message="Could not load the current SVG for inspection." />
        ) : observed === null ? (
          <p className="m-0 text-[0.85rem] text-paper-muted" role="status">
            Reading rendered SVG…
          </p>
        ) : (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[0.9rem]">
            <dt className="text-[0.8rem] text-paper-muted">Width</dt>
            <dd className="m-0 break-words">
              {observed.width !== null ? `${observed.width}px` : "—"}
            </dd>
            <dt className="text-[0.8rem] text-paper-muted">Height</dt>
            <dd className="m-0 break-words">
              {observed.height !== null ? `${observed.height}px` : "—"}
            </dd>
            {observed.viewBox ? (
              <>
                <dt className="text-[0.8rem] text-paper-muted">ViewBox</dt>
                <dd className="m-0 break-words">
                  {observed.viewBox.join(" ")}
                </dd>
              </>
            ) : null}
            <dt className="text-[0.8rem] text-paper-muted">Elements</dt>
            <dd className="m-0 break-words">{observed.totalElements}</dd>
          </dl>
        )}
        {sortedCounts.length > 0 ? (
          <ul className="m-2 mt-3 flex list-none flex-col gap-1 p-0 text-[0.85rem]">
            {sortedCounts.map(([name, count]) => (
              <li key={name} className="flex justify-between gap-3">
                <code>{name}</code>
                <span>{count}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {inspectionGeometry ? (
        <section>
          <h3 className="m-0 mb-2 text-[0.8rem] font-semibold uppercase tracking-wide text-paper-muted">
            Resolved geometry
          </h3>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[0.9rem]">
            <dt className="text-[0.8rem] text-paper-muted">Anchors</dt>
            <dd className="m-0 break-words">
              {inspectionGeometry.anchors?.length ?? 0}
            </dd>
            <dt className="text-[0.8rem] text-paper-muted">Extrema</dt>
            <dd className="m-0 break-words">
              {inspectionGeometry.extrema?.length ?? 0}
            </dd>
            {inspectionGeometry.inkBounds ? (
              <>
                <dt className="text-[0.8rem] text-paper-muted">Ink bounds</dt>
                <dd className="m-0 break-words">
                  {inspectionGeometry.inkBounds.x}, {inspectionGeometry.inkBounds.y},{" "}
                  {inspectionGeometry.inkBounds.width}×
                  {inspectionGeometry.inkBounds.height}
                </dd>
              </>
            ) : null}
          </dl>
        </section>
      ) : null}
      <section>
        <h3 className="m-0 mb-2 text-[0.8rem] font-semibold uppercase tracking-wide text-paper-muted">
          Design record
        </h3>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 text-[0.9rem]">
          <dt className="text-[0.8rem] text-paper-muted">Source path</dt>
          <dd className="m-0 break-words">
            <code>{design.sourcePath}</code>
          </dd>
          <dt className="text-[0.8rem] text-paper-muted">Canvas</dt>
          <dd className="m-0 break-words">
            {design.canvas.width} × {design.canvas.height}px
            {design.canvas.pixelRatio !== undefined
              ? ` · pixel ratio ${design.canvas.pixelRatio}`
              : null}
          </dd>
          <dt className="text-[0.8rem] text-paper-muted">Variant</dt>
          <dd className="m-0 break-words">{variantId}</dd>
          <dt className="text-[0.8rem] text-paper-muted">Status</dt>
          <dd className="m-0 break-words">{variant?.status ?? "—"}</dd>
          {design.adapter ? (
            <>
              <dt className="text-[0.8rem] text-paper-muted">Adapter</dt>
              <dd className="m-0 break-words">{design.adapter}</dd>
            </>
          ) : null}
          {variant?.source ? (
            <>
              <dt className="text-[0.8rem] text-paper-muted">Variant source</dt>
              <dd className="m-0 break-words">{variant.source}</dd>
            </>
          ) : null}
          {variant?.exportName ? (
            <>
              <dt className="text-[0.8rem] text-paper-muted">Export name</dt>
              <dd className="m-0 break-words">{variant.exportName}</dd>
            </>
          ) : null}
          {variant?.matrixId ? (
            <>
              <dt className="text-[0.8rem] text-paper-muted">Matrix id</dt>
              <dd className="m-0 break-words">{variant.matrixId}</dd>
            </>
          ) : null}
          {variant?.tags && variant.tags.length > 0 ? (
            <>
              <dt className="text-[0.8rem] text-paper-muted">Tags</dt>
              <dd className="m-0 break-words">{variant.tags.join(", ")}</dd>
            </>
          ) : null}
        </dl>
      </section>
    </div>
  );
}