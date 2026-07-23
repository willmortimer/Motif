export type SvgExportMode = "editable" | "production";

export interface OptimizeSvgOptions {
  mode?: SvgExportMode;
}

/**
 * Lightweight, deterministic SVG cleanup without external optimizers.
 * `editable` preserves authoring structure; `production` strips comments,
 * scripts, and event handlers for safer delivery.
 */
export function optimizeSvg(
  svg: string,
  options: OptimizeSvgOptions = {},
): string {
  const mode = options.mode ?? "production";
  let result = svg.trim();

  if (mode === "editable") {
    return result;
  }

  result = result.replace(/<!--[\s\S]*?-->/g, "");
  result = result.replace(/<script\b[\s\S]*?<\/script>/gi, "");
  result = result.replace(/\s+on[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*')/g, "");
  result = result.replace(/\s{2,}/g, " ");
  result = result.replace(/>\s+</g, "><");
  return result.trim();
}
