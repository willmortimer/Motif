import { designPath } from "../router.ts";
import type { GalleryDesign } from "../types.ts";
import { ParameterControls } from "./ParameterControls.tsx";

interface DesignMetadataPanelProps {
  design: GalleryDesign;
  variantId: string;
}

export function DesignMetadataPanel({
  design,
  variantId,
}: DesignMetadataPanelProps) {
  const variant = design.variants.find((entry) => entry.id === variantId);

  return (
    <>
      <h2 className="font-display mt-0 mb-2 text-[0.95rem]">Metadata</h2>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
        <dt className="text-[0.8rem] text-paper-muted">Design</dt>
        <dd className="m-0 break-words">
          <a href={designPath(design.id)}>{design.title}</a>
        </dd>
        <dt className="text-[0.8rem] text-paper-muted">Variant</dt>
        <dd className="m-0 break-words">{variantId}</dd>
        <dt className="text-[0.8rem] text-paper-muted">Canvas</dt>
        <dd className="m-0 break-words">
          {design.canvas.width} × {design.canvas.height}px
        </dd>
        <dt className="text-[0.8rem] text-paper-muted">Source</dt>
        <dd className="m-0 break-words">
          <code>{design.sourcePath}</code>
        </dd>
        {variant?.status ? (
          <>
            <dt className="text-[0.8rem] text-paper-muted">Status</dt>
            <dd className="m-0 break-words">{variant.status}</dd>
          </>
        ) : null}
        {variant?.group ? (
          <>
            <dt className="text-[0.8rem] text-paper-muted">Group</dt>
            <dd className="m-0 break-words">{variant.group}</dd>
          </>
        ) : null}
      </dl>
      <h2 className="font-display mt-4 mb-2 text-[0.95rem]">Variants</h2>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {design.variants.map((entry) => (
          <li key={entry.id}>
            <a
              href={`/design/${encodeURIComponent(design.id)}/${encodeURIComponent(entry.id)}`}
              aria-current={entry.id === variantId ? "page" : undefined}
              className={
                entry.id === variantId
                  ? "font-semibold text-accent-text"
                  : undefined
              }
            >
              {entry.title ?? entry.id}
            </a>
          </li>
        ))}
      </ul>
      <h2 className="font-display mt-4 mb-2 text-[0.95rem]">Parameters</h2>
      <ParameterControls design={design} variant={variant} variantId={variantId} />
    </>
  );
}