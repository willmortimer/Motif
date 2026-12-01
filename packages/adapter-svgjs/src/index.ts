/// <reference path="./svgdom.d.ts" />
/**
 * @motif/adapter-svgjs — SVG.js vector authoring helpers.
 *
 * Adapter id: `"svgjs"` (alias: `"adapter-svgjs"`).
 * Designs should call these helpers and return an SVG string from `render()`.
 */

import { SVG, registerWindow, type Svg } from "@svgdotjs/svg.js";
import { createSVGWindow } from "svgdom";

export type SvgJsCanvas = Svg;

export type SvgJsSize = { width: number; height: number };

/**
 * Create an SVG.js canvas sized to the design canvas.
 * Uses a fresh svgdom window per call for isolation.
 */
export function createSvgCanvas(size: SvgJsSize): SvgJsCanvas {
  const window = createSVGWindow();
  registerWindow(window, window.document);
  const canvas = SVG(window.document.documentElement) as SvgJsCanvas;
  canvas.size(size.width, size.height);
  return canvas;
}

/**
 * Serialize an SVG.js canvas to an SVG document string.
 *
 * svgdom rejects `xmlns` attributes created without the XMLNS namespace URI
 * (Invalid State Error). Strip Motif-incompatible declarations before export;
 * serialization re-emits a correct `xmlns`.
 */
export function exportSvgJs(canvas: SvgJsCanvas): string {
  const node = canvas.node as Element;
  for (const attr of [...node.attributes]) {
    if (attr.name === "xmlns" || attr.name.startsWith("xmlns:")) {
      node.removeAttribute(attr.name);
    }
  }

  const exported = canvas.svg();
  const trimmed = exported.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error("SVG.js export did not produce an <svg> document");
  }
  return trimmed;
}

/**
 * Run a draw callback on a fresh SVG.js canvas and return SVG.
 */
export function renderSvgJs(
  size: SvgJsSize,
  draw: (canvas: SvgJsCanvas) => void,
): string {
  const canvas = createSvgCanvas(size);
  draw(canvas);
  return exportSvgJs(canvas);
}

export { SVG };
