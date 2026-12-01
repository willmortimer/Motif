import type { GalleryDesign, GalleryVariant } from "../types.ts";

interface InspectPanelProps {
  design: GalleryDesign;
  variant: GalleryVariant | undefined;
  variantId: string;
}

export function InspectPanel({ design, variant, variantId }: InspectPanelProps) {
  return (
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
  );
}