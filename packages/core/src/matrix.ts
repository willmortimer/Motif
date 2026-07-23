import type { ExpandedVariant, VariantMatrixDefinition } from "./types.ts";

function formatArgValue(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value === null) {
    return "null";
  }
  return JSON.stringify(value);
}

/**
 * Build a deterministic, URL- and filesystem-safe variant segment:
 * `strokeWidth-96_cap-round`
 */
export function formatMatrixVariantId(
  args: Record<string, unknown>,
  keys: readonly string[],
): string {
  return keys.map((key) => `${key}-${formatArgValue(args[key])}`).join("_");
}

function cartesianProduct(
  entries: ReadonlyArray<readonly [string, readonly unknown[]]>,
): Record<string, unknown>[] {
  if (entries.length === 0) {
    return [{}];
  }

  let rows: Record<string, unknown>[] = [{}];

  for (const [key, values] of entries) {
    const next: Record<string, unknown>[] = [];
    for (const row of rows) {
      for (const value of values) {
        next.push({ ...row, [key]: value });
      }
    }
    rows = next;
  }

  return rows;
}

/**
 * Expand a variant matrix into resolved variant entries with stable IDs
 * (`StrokeStudy/strokeWidth-96_cap-round`).
 */
export function expandMatrix(
  matrix: VariantMatrixDefinition,
): ExpandedVariant[] {
  const keys = Object.keys(matrix.args);
  const entries = keys.map(
    (key) => [key, matrix.args[key] ?? []] as const,
  );
  const combinations = cartesianProduct(entries);
  const expanded: ExpandedVariant[] = [];

  for (const args of combinations) {
    if (matrix.filter !== undefined && !matrix.filter(args)) {
      continue;
    }

    const variantSegment = formatMatrixVariantId(args, keys);
    const item: ExpandedVariant = {
      id:
        variantSegment.length === 0
          ? matrix.id
          : `${matrix.id}/${variantSegment}`,
      args,
    };

    if (matrix.title !== undefined) {
      item.title = matrix.title;
    }
    if (matrix.group !== undefined) {
      item.group = matrix.group;
    }
    if (matrix.tags !== undefined) {
      item.tags = matrix.tags;
    }
    if (matrix.status !== undefined) {
      item.status = matrix.status;
    }

    expanded.push(item);
  }

  return expanded;
}
