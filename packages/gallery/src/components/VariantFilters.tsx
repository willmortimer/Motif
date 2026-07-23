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
    <div class="controls-row filter-row">
      {statuses.length > 0 ? (
        <label class="filter-control">
          <span class="controls-label">Status</span>
          <select
            class="filter-select"
            value={filters.status ?? ""}
            onChange={(event) => {
              const target = event.currentTarget;
              onChange({
                ...filters,
                status: target.value.length > 0 ? target.value : null,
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
        <label class="filter-control">
          <span class="controls-label">Tag</span>
          <select
            class="filter-select"
            value={filters.tag ?? ""}
            onChange={(event) => {
              const target = event.currentTarget;
              onChange({
                ...filters,
                tag: target.value.length > 0 ? target.value : null,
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
