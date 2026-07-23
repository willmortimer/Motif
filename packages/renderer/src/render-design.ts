import type {
  DesignDefinition,
  NormalizedArtifact,
  RenderRequest,
} from "@motif/core";

import {
  adaptRenderOutput,
  isSvgAdapterId,
  resolveAdapterId,
  resolveAdapterOutputKind,
} from "./adapters.ts";
import { renderCanvas2dDesign } from "./canvas-2d.ts";
import { normalizeSvg } from "./normalize.ts";
import { resolveDesignRenderContext } from "./render-context.ts";

export interface RenderDesignOptions<TArgs = Record<string, unknown>> {
  design: DesignDefinition<TArgs>;
  variantArgs?: Record<string, unknown>;
  request?: Partial<RenderRequest>;
}

export interface RenderDesignResult {
  artifact: NormalizedArtifact;
  svg?: string;
  raster?: Uint8Array;
}

/**
 * Render a design module through its adapter and normalize the artifact.
 */
export function renderDesign<TArgs = Record<string, unknown>>(
  options: RenderDesignOptions<TArgs>,
): RenderDesignResult {
  const { design } = options;
  const adapterId = resolveAdapterId(design.adapter);

  if (adapterId === "canvas-2d") {
    return renderCanvas2dDesign(options);
  }

  if (adapterId === "p5") {
    throw new Error(
      'Adapter "p5" requires @motif/adapter-p5. Import renderP5Design from that package.',
    );
  }

  if (adapterId === "three-svg" || adapterId === "three-webgl") {
    throw new Error(
      `Adapter "${adapterId}" requires @motif/adapter-three. Import renderThreeDesign from that package.`,
    );
  }

  const outputKind = resolveAdapterOutputKind(adapterId);
  if (outputKind !== "vector" || !isSvgAdapterId(adapterId)) {
    throw new Error(`Unsupported adapter routing for "${adapterId}"`);
  }

  const { context } = resolveDesignRenderContext(
    design,
    options.variantArgs,
    options.request ?? {},
  );

  const output = design.render(context);
  const rawSvg = adaptRenderOutput(output, adapterId);
  const normalized = normalizeSvg(rawSvg);

  const artifact: NormalizedArtifact = {
    kind: "vector",
    hash: normalized.hash,
    width: normalized.width,
    height: normalized.height,
    mediaType: "image/svg+xml",
    svg: normalized.svg,
  };

  return {
    artifact,
    svg: normalized.svg,
  };
}
