import { normalizeSvg as normalizeSvgDocument } from "@motif/svg-document";

/**
 * Normalized SVG used by the renderer. Dimensions come from the document
 * model: width and height are viewport pixels, and viewBox keeps its origin.
 */
export interface NormalizeSvgResult {
  svg: string;
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  hash: string;
}

/**
 * Parse, serialize, and hash an SVG document.
 * Percent and physical units throw. The serialized document is the hash input.
 */
export function normalizeSvg(svg: string): NormalizeSvgResult {
  return normalizeSvgDocument(svg);
}
