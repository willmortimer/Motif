import { parseSelector } from "@motif/core";

import type { LoadedDesign, LoadedVariant, MotifProject } from "./types.ts";

export interface SelectorMatch {
  readonly designId: string;
  readonly variantId: string;
  readonly design: LoadedDesign;
  readonly variant: LoadedVariant;
}

export interface ResolveSelectorResult {
  readonly matches: readonly SelectorMatch[];
}

function compareMatches(left: SelectorMatch, right: SelectorMatch): number {
  const byDesign = left.designId.localeCompare(right.designId);
  if (byDesign !== 0) {
    return byDesign;
  }
  return left.variantId.localeCompare(right.variantId);
}

function matchAllVariants(
  designs: Iterable<LoadedDesign>,
  predicate: (variant: LoadedVariant) => boolean,
): SelectorMatch[] {
  const matches: SelectorMatch[] = [];
  for (const design of designs) {
    for (const variant of design.variants) {
      if (predicate(variant)) {
        matches.push({
          designId: design.id,
          variantId: variant.id,
          design,
          variant,
        });
      }
    }
  }
  return matches.sort(compareMatches);
}

/**
 * Resolve a selector string against a loaded project.
 *
 * - `design` / `design/variant`: 0 or 1 match (design-only never matches a
 *   variant pair; use `design/variant`, `tag:`, or `status:`)
 * - `tag:<tag>` / `status:<status>`: every matching variant across designs
 */
export function resolveSelector(
  project: MotifProject,
  selector: string,
): ResolveSelectorResult {
  const parsed = parseSelector(selector);

  switch (parsed.kind) {
    case "design": {
      const design = project.designs.get(parsed.designId);
      if (!design || parsed.variantId === undefined) {
        return { matches: [] };
      }

      const variant = design.variants.find(
        (entry) => entry.id === parsed.variantId,
      );
      if (!variant) {
        return { matches: [] };
      }

      return {
        matches: [
          {
            designId: design.id,
            variantId: variant.id,
            design,
            variant,
          },
        ],
      };
    }
    case "tag":
      return {
        matches: matchAllVariants(project.designs.values(), (variant) =>
          Boolean(variant.tags?.includes(parsed.tag)),
        ),
      };
    case "status":
      return {
        matches: matchAllVariants(
          project.designs.values(),
          (variant) => variant.status === parsed.status,
        ),
      };
    default: {
      const _exhaustive: never = parsed;
      return _exhaustive;
    }
  }
}
