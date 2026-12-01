import { useMemo } from "react";

import { useGalleryViewport } from "../store.ts";
import type { GalleryArgValue, GalleryDesign, GalleryVariant } from "../types.ts";
import { exposedArgs, resolvedArgs } from "./args.ts";
import { buildSelector } from "../api.ts";

interface ParameterControlsProps {
  design: GalleryDesign;
  variant: GalleryVariant | undefined;
  variantId: string;
}

export function ParameterControls({
  design,
  variant,
  variantId,
}: ParameterControlsProps) {
  const selector = buildSelector(design.id, variantId);
  const overrides = useGalleryViewport(
    (state) => state.argOverridesBySelector[selector],
  );
  const setArgOverride = useGalleryViewport((state) => state.setArgOverride);

  const baseArgs = useMemo(
    () => exposedArgs(design, variant),
    [design, variant],
  );
  const args = useMemo(
    () => resolvedArgs(baseArgs, overrides),
    [baseArgs, overrides],
  );
  const entries = useMemo(
    () =>
      Object.keys(args)
        .sort()
        .map((key) => [key, args[key]!] as const),
    [args],
  );

  if (entries.length === 0) {
    return (
      <p className="m-0 text-[0.85rem] text-paper-muted">
        No exposed numeric or string parameters on this variant.
      </p>
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {entries.map(([key, value]) => (
        <li key={key}>
          <label className="mb-1 block text-[0.75rem] text-paper-muted">
            {key}
            {typeof value === "boolean" ? (
              <input
                type="checkbox"
                className="mt-1"
                checked={value}
                onChange={(event) => {
                  setArgOverride(selector, key, event.target.checked);
                }}
              />
            ) : typeof value === "number" ? (
              <input
                type="number"
                className="mt-1 w-full rounded-lg border border-line bg-ink-raised px-2 py-1.5 text-[0.9rem]"
                value={value}
                onChange={(event) => {
                  const parsed = Number(event.target.value);
                  if (Number.isFinite(parsed)) {
                    setArgOverride(selector, key, parsed);
                  }
                }}
              />
            ) : (
              <input
                type="text"
                className="mt-1 w-full rounded-lg border border-line bg-ink-raised px-2 py-1.5 text-[0.9rem]"
                value={value}
                onChange={(event) => {
                  setArgOverride(selector, key, event.target.value as GalleryArgValue);
                }}
              />
            )}
          </label>
        </li>
      ))}
    </ul>
  );
}