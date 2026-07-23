import type { ParsedSelector, VariantStatus } from "./types.ts";

const VARIANT_STATUSES = new Set<VariantStatus>([
  "exploratory",
  "candidate",
  "featured",
  "rejected",
  "final",
]);

function isVariantStatus(value: string): value is VariantStatus {
  return VARIANT_STATUSES.has(value as VariantStatus);
}

/**
 * Parse Motif selectors.
 *
 * Supported grammar:
 * - `design` — design id only
 * - `design/variant…` — design id + variant id (everything after the first `/`,
 *   so matrix paths like `StrokeStudy/strokeWidth-96_cap-round` stay intact)
 * - `tag:<tag>` — select by variant tag
 * - `status:<status>` — select by variant status
 *   (`exploratory` | `candidate` | `featured` | `rejected` | `final`)
 *
 * `tag:` / `status:` prefixes win over design ids. Design/variant strings keep
 * their historical shape for backward compatibility.
 */
export function parseSelector(selector: string): ParsedSelector {
  const trimmed = selector.trim();
  if (trimmed.length === 0) {
    throw new Error("Selector must be a non-empty string");
  }

  if (trimmed.startsWith("tag:")) {
    const tag = trimmed.slice("tag:".length);
    if (tag.length === 0) {
      throw new Error(`Invalid selector: missing tag in "${selector}"`);
    }
    return { kind: "tag", tag };
  }

  if (trimmed.startsWith("status:")) {
    const status = trimmed.slice("status:".length);
    if (status.length === 0) {
      throw new Error(`Invalid selector: missing status in "${selector}"`);
    }
    if (!isVariantStatus(status)) {
      throw new Error(
        `Invalid selector: status must be one of exploratory|candidate|featured|rejected|final (got "${status}")`,
      );
    }
    return { kind: "status", status };
  }

  const slash = trimmed.indexOf("/");
  if (slash === -1) {
    return { kind: "design", designId: trimmed };
  }

  const designId = trimmed.slice(0, slash);
  const variantId = trimmed.slice(slash + 1);

  if (designId.length === 0) {
    throw new Error(`Invalid selector: missing design id in "${selector}"`);
  }
  if (variantId.length === 0) {
    throw new Error(`Invalid selector: missing variant id in "${selector}"`);
  }

  return { kind: "design", designId, variantId };
}

/** Format a design / optional variant into a selector string. */
export function formatSelector(
  designId: string,
  variantId?: string,
): string;
/** Format a parsed selector back into its canonical string. */
export function formatSelector(parsed: ParsedSelector): string;
export function formatSelector(
  designIdOrParsed: string | ParsedSelector,
  variantId?: string,
): string {
  if (typeof designIdOrParsed !== "string") {
    switch (designIdOrParsed.kind) {
      case "design":
        return formatDesignSelector(
          designIdOrParsed.designId,
          designIdOrParsed.variantId,
        );
      case "tag":
        return `tag:${designIdOrParsed.tag}`;
      case "status":
        return `status:${designIdOrParsed.status}`;
      default: {
        const _exhaustive: never = designIdOrParsed;
        return _exhaustive;
      }
    }
  }

  return formatDesignSelector(designIdOrParsed, variantId);
}

function formatDesignSelector(designId: string, variantId?: string): string {
  if (variantId === undefined || variantId.length === 0) {
    return designId;
  }
  return `${designId}/${variantId}`;
}
