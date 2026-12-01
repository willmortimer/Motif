/// <reference path="./paper-jsdom.d.ts" />
/**
 * @motif/adapter-paper — Paper.js vector authoring helpers.
 *
 * Adapter id: `"paper"` (alias: `"adapter-paper"`).
 * Designs should call these helpers and return an SVG string from `render()`.
 */

import paper from "paper-jsdom";

export type PaperScope = typeof paper;
export type PaperSize = { width: number; height: number };

/**
 * Create an isolated Paper.js scope sized to the design canvas.
 */
export function createPaperScope(size: PaperSize): PaperScope {
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(size.width, size.height));
  return scope;
}

/**
 * Export the active project as an SVG document string.
 */
export function exportPaperSvg(
  scope: PaperScope,
  options: { bounds?: "content" | "view" } = {},
): string {
  const exported = scope.project.exportSVG({
    asString: true,
    bounds: options.bounds ?? "view",
  });
  if (typeof exported !== "string") {
    throw new Error("Paper.js exportSVG did not return a string");
  }
  const trimmed = exported.trim();
  if (!trimmed.startsWith("<svg")) {
    throw new Error("Paper.js export did not produce an <svg> document");
  }
  return trimmed;
}

/**
 * Run a draw callback in a fresh Paper scope and return SVG.
 */
export function renderPaperSvg(
  size: PaperSize,
  draw: (scope: PaperScope) => void,
): string {
  const scope = createPaperScope(size);
  draw(scope);
  return exportPaperSvg(scope);
}

export { paper };
