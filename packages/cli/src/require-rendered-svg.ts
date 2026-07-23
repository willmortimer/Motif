import type { RenderDesignResult } from "@motif/renderer";

import { ExitCode } from "./exit-codes.ts";
import { CliError } from "./protocol.ts";

/**
 * Vector CLI paths require SVG output; canvas/raster adapters may omit it.
 */
export function requireRenderedSvg(
  rendered: RenderDesignResult,
  context: { designId: string; variantId?: string },
): string {
  if (rendered.svg === undefined) {
    const label =
      context.variantId === undefined
        ? context.designId
        : `${context.designId}/${context.variantId}`;
    throw new CliError(
      `Render produced no SVG for ${label}`,
      ExitCode.Render,
      context,
    );
  }
  return rendered.svg;
}
