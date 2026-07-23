import type { NormalizedArtifact } from "@motif/core";
import {
  adaptRenderOutput,
  normalizePng,
  normalizeSvg,
  resolveAdapterId,
  resolveAdapterOutputKind,
  resolveDesignRenderContext,
  type RenderDesignOptions,
  type RenderDesignResult,
} from "@motif/renderer";

import { runThreeSvgScene, type ThreeSvgSceneFn } from "./three-svg.ts";
import { runThreeWebglScene, type ThreeWebglSceneFn } from "./three-webgl.ts";

function requireThreeSvgScene(output: unknown): ThreeSvgSceneFn {
  if (typeof output !== "function") {
    throw new Error(
      'Adapter "three-svg" expects render() to return a scene builder function',
    );
  }
  return output as ThreeSvgSceneFn;
}

function requireThreeWebglScene(output: unknown): ThreeWebglSceneFn {
  if (typeof output !== "function") {
    throw new Error(
      'Adapter "three-webgl" expects render() to return a scene builder function',
    );
  }
  return output as ThreeWebglSceneFn;
}

/**
 * Render a design through Three.js (SVG or WebGL adapters).
 */
export function renderThreeDesign<TArgs = Record<string, unknown>>(
  options: RenderDesignOptions<TArgs>,
): RenderDesignResult {
  const { design, variantArgs, request = {} } = options;
  const adapterId = resolveAdapterId(design.adapter);
  const outputKind = resolveAdapterOutputKind(adapterId);

  if (adapterId !== "three-svg" && adapterId !== "three-webgl") {
    throw new Error(`Expected three adapter, received "${adapterId}"`);
  }

  const { context, width, height } = resolveDesignRenderContext(
    design,
    variantArgs,
    request,
  );
  const output = design.render(context);

  if (outputKind === "vector") {
    const build = requireThreeSvgScene(output);
    const rawSvg = runThreeSvgScene(build, width, height);
    const normalized = normalizeSvg(adaptRenderOutput(rawSvg, "three-svg"));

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

  const build = requireThreeWebglScene(output);
  const png = runThreeWebglScene(build, width, height);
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
