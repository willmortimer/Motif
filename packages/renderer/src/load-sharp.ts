import type Sharp from "sharp";

type SharpFn = typeof Sharp;

let loading: Promise<SharpFn> | undefined;

/**
 * Load Sharp on the first encode, resize, inspect, or pixel diff.
 * Importing the renderer must not dlopen libvips.
 */
export function loadSharp(): Promise<SharpFn> {
  if (loading === undefined) {
    loading = import("sharp").then((mod) => mod.default);
  }
  return loading;
}
