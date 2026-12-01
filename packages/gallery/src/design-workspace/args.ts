import type {
  GalleryArgValue,
  GalleryDesign,
  GalleryVariant,
} from "../types.ts";

export function exposedArgs(
  design: GalleryDesign,
  variant: GalleryVariant | undefined,
): Record<string, GalleryArgValue> {
  const merged: Record<string, unknown> = {
    ...(design.args ?? {}),
    ...(variant?.args ?? {}),
  };
  const out: Record<string, GalleryArgValue> = {};
  for (const [key, value] of Object.entries(merged)) {
    if (
      typeof value === "number" ||
      typeof value === "string" ||
      typeof value === "boolean"
    ) {
      out[key] = value;
    }
  }
  return out;
}

export function resolvedArgs(
  base: Record<string, GalleryArgValue>,
  overrides: Record<string, GalleryArgValue> | undefined,
): Record<string, GalleryArgValue> {
  if (!overrides) {
    return base;
  }
  return { ...base, ...overrides };
}