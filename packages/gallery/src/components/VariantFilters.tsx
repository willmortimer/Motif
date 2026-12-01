import type { GalleryVariant } from "../types.ts";

export interface VariantFilterState {
  status: string | null;
  tag: string | null;
}

export function collectFilterOptions(variants: readonly GalleryVariant[]): {
  statuses: string[];
  tags: string[];
} {
  const statusSet = new Set<string>();
  const tagSet = new Set<string>();

  for (const variant of variants) {
    if (variant.status) {
      statusSet.add(variant.status);
    }
    for (const tag of variant.tags ?? []) {
      tagSet.add(tag);
    }
  }

  return {
    statuses: [...statusSet].sort(),
    tags: [...tagSet].sort(),
  };
}

export function filterVariants(
  variants: readonly GalleryVariant[],
  filters: VariantFilterState,
): GalleryVariant[] {
  return variants.filter((variant) => {
    if (filters.status && variant.status !== filters.status) {
      return false;
    }
    if (filters.tag && !variant.tags?.includes(filters.tag)) {
      return false;
    }
    return true;
  });
}

interface VariantFiltersProps {
  variants: readonly GalleryVariant[];
  filters: VariantFilterState;
  onChange: (next: VariantFilterState) => void;
}

export function VariantFilters({
  variants,
  filters,
  onChange,
}: VariantFiltersProps) {
  const { statuses, tags } = collectFilterOptions(variants);
  if (statuses.length === 0 && tags.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      {statuses.length > 0 ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.85rem] text-paper-muted">Status</span>
          <select
            className="rounded-lg border border-line-strong bg-ink-raised px-2.5 py-1.5 font-inherit text-inherit"
            value={filters.status ?? ""}
            onChange={(event) => {
              const value = event.currentTarget.value;
              onChange({
                ...filters,
                status: value.length > 0 ? value : null,
              });
            }}
          >
            <option value="">All</option>
            {statuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {tags.length > 0 ? (
        <label className="flex flex-col gap-1.5">
          <span className="text-[0.85rem] text-paper-muted">Tag</span>
          <select
            className="rounded-lg border border-line-strong bg-ink-raised px-2.5 py-1.5 font-inherit text-inherit"
            value={filters.tag ?? ""}
            onChange={(event) => {
              const value = event.currentTarget.value;
              onChange({
                ...filters,
                tag: value.length > 0 ? value : null,
              });
            }}
          >
            <option value="">All</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </div>
  );
}
