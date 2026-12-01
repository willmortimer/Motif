import { useMemo } from "react";

import { buildSelector } from "../api.ts";
import { useGalleryViewport } from "../store.ts";
import type { GalleryDesign, GalleryVariant } from "../types.ts";
import { exposedArgs, resolvedArgs } from "./args.ts";

interface ConstructionParameterDraftsProps {
  design: GalleryDesign;
  variant: GalleryVariant | undefined;
  variantId: string;
}

function numericStep(value: number): number {
  if (Number.isInteger(value)) {
    return 1;
  }
  const abs = Math.abs(value);
  if (abs >= 10) {
    return 0.5;
  }
  if (abs >= 1) {
    return 0.1;
  }
  return 0.01;
}

export function ConstructionParameterDrafts({
  design,
  variant,
  variantId,
}: ConstructionParameterDraftsProps) {
  const selector = buildSelector(design.id, variantId);
  const overrides = useGalleryViewport(
    (state) => state.argOverridesBySelector[selector],
  );
  const pushArgDraft = useGalleryViewport((state) => state.pushArgDraft);
  const undoArgDraft = useGalleryViewport((state) => state.undoArgDraft);
  const redoArgDraft = useGalleryViewport((state) => state.redoArgDraft);
  const draftHistory = useGalleryViewport(
    (state) => state.argDraftHistoryBySelector[selector],
  );

  const baseArgs = useMemo(
    () => exposedArgs(design, variant),
    [design, variant],
  );
  const args = useMemo(
    () => resolvedArgs(baseArgs, overrides),
    [baseArgs, overrides],
  );

  const numericEntries = useMemo(
    () =>
      Object.keys(args)
        .filter((key) => typeof args[key] === "number")
        .sort()
        .map((key) => [key, args[key] as number] as const),
    [args],
  );

  const canUndo = (draftHistory?.past.length ?? 0) > 0;
  const canRedo = (draftHistory?.future.length ?? 0) > 0;

  if (numericEntries.length === 0) {
    return (
      <p className="m-0 text-[0.85rem] text-paper-muted">
        No numeric design parameters to draft on this variant.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button
          type="button"
          data-testid="construction-undo"
          className="rounded-lg border border-line bg-ink-raised px-2.5 py-1 text-[0.8rem] enabled:hover:border-accent disabled:opacity-40"
          disabled={!canUndo}
          onClick={() => undoArgDraft(selector)}
        >
          Undo
        </button>
        <button
          type="button"
          data-testid="construction-redo"
          className="rounded-lg border border-line bg-ink-raised px-2.5 py-1 text-[0.8rem] enabled:hover:border-accent disabled:opacity-40"
          disabled={!canRedo}
          onClick={() => redoArgDraft(selector)}
        >
          Redo
        </button>
      </div>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {numericEntries.map(([key, value]) => (
          <li key={key}>
            <label className="mb-1 block text-[0.75rem] text-paper-muted">
              {key}
              <input
                type="number"
                step={numericStep(value)}
                className="mt-1 w-full rounded-lg border border-line bg-ink-raised px-2 py-1.5 text-[0.9rem]"
                value={value}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  if (Number.isFinite(parsed)) {
                    pushArgDraft(selector, key, parsed);
                  }
                }}
              />
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}