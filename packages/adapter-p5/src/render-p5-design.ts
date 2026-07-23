import type { DesignDefinition, NormalizedArtifact, RenderRequest } from "@motif/core";
import {
  normalizePng,
  resolveAdapterId,
  resolveDesignRenderContext,
  type RenderDesignOptions,
  type RenderDesignResult,
} from "@motif/renderer";

import { runP5Sketch, type P5Sketch } from "./p5-runtime.ts";

function requireP5Sketch(output: unknown): P5Sketch {
  if (typeof output !== "function") {
    throw new Error('Adapter "p5" expects render() to return a p5 sketch function');
  }
  return output as P5Sketch;
}

/**
 * Render a design through the p5.js adapter.
 */
export function renderP5Design<TArgs = Record<string, unknown>>(
  options: RenderDesignOptions<TArgs>,
): RenderDesignResult {
  const { design, variantArgs, request = {} } = options;
  const adapterId = resolveAdapterId(design.adapter);
  if (adapterId !== "p5") {
    throw new Error(`Expected p5 adapter, received "${adapterId}"`);
  }

  const { context, width, height } = resolveDesignRenderContext(
    design,
    variantArgs,
    request,
  );
  const sketch = requireP5Sketch(design.render(context));
  const png = runP5Sketch(sketch, width, height, context.seed);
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

export type { DesignDefinition, RenderRequest };
