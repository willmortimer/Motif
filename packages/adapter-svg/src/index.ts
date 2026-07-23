export {
  adaptRenderOutput,
  isSvgString,
  normalizeSvg,
  renderDesign,
  resolveAdapterId,
  serializeVNode,
  type NormalizeSvgResult,
  type RenderDesignOptions,
  type RenderDesignResult,
  type SvgAdapterId,
  type VNode,
} from "@motif/renderer";

import { normalizeSvg } from "@motif/renderer";

/**
 * Normalize a raw SVG file/string into Motif's canonical SVG document shape.
 */
export function adaptRawSvg(svg: string) {
  return normalizeSvg(svg.trim());
}

/**
 * Normalize SVG returned directly from a render function.
 */
export function adaptSvgString(svg: string) {
  const trimmed = svg.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error("SVG string must start with <svg");
  }
  return normalizeSvg(trimmed);
}
