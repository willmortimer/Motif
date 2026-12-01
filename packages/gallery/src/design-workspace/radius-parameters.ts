import type { GalleryArgValue } from "../types.ts";

/** Variant-declared numeric parameters named `radius` or ending with `Radius`. */
export function declaredRadiusParameterKeys(
  baseArgs: Readonly<Record<string, GalleryArgValue>>,
): readonly string[] {
  return Object.keys(baseArgs)
    .filter(
      (key) =>
        (key === "radius" || key.endsWith("Radius")) &&
        typeof baseArgs[key] === "number",
    )
    .sort();
}