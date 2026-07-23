import { createCanvas } from "canvas";

import type { DesignDefinition, NormalizedArtifact, RenderRequest } from "@motif/core";

import { resolveAdapterId } from "./adapters.ts";
import { normalizePng } from "./normalize-raster.ts";
import { resolveDesignRenderContext } from "./render-context.ts";
import type { RenderDesignOptions, RenderDesignResult } from "./render-design.ts";

export type Canvas2dDrawFn = (
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
) => void;

function requireCanvas2dDraw(output: unknown): Canvas2dDrawFn {
  if (typeof output !== "function") {
    throw new Error(
      'Adapter "canvas-2d" expects render() to return a draw function',
    );
  }
  return output as Canvas2dDrawFn;
}

function canvasToPng(
  canvas: ReturnType<typeof createCanvas>,
): Uint8Array {
  return new Uint8Array(canvas.toBuffer("image/png"));
}

/**
 * Run a canvas-2d draw callback on a node-canvas surface and return PNG bytes.
 */
export function runCanvas2dDraw(
  draw: Canvas2dDrawFn,
  width: number,
  height: number,
  pixelRatio = 1,
): Uint8Array {
  const canvas = createCanvas(
    Math.max(1, Math.round(width * pixelRatio)),
    Math.max(1, Math.round(height * pixelRatio)),
  );
  const ctx = canvas.getContext("2d");
  ctx.scale(pixelRatio, pixelRatio);
  draw(ctx as unknown as CanvasRenderingContext2D, { width, height });
  return canvasToPng(canvas);
}

/**
 * Render a design through the built-in canvas-2d adapter.
 */
export function renderCanvas2dDesign<TArgs = Record<string, unknown>>(
  options: RenderDesignOptions<TArgs>,
): RenderDesignResult {
  const { design, variantArgs, request = {} } = options;
  const adapterId = resolveAdapterId(design.adapter);
  if (adapterId !== "canvas-2d") {
    throw new Error(`Expected canvas-2d adapter, received "${adapterId}"`);
  }

  const { context, width, height, pixelRatio } = resolveDesignRenderContext(
    design,
    variantArgs,
    request,
  );
  const draw = requireCanvas2dDraw(design.render(context));
  const png = runCanvas2dDraw(draw, width, height, pixelRatio);
  const normalized = normalizePng(png, width, height);

  const artifact: NormalizedArtifact = {
    kind: "raster",
    hash: normalized.hash,
    width: normalized.width,
    height: normalized.height,
    mediaType: normalized.mediaType,
  };

  return {
    artifact,
    raster: normalized.data,
  };
}
