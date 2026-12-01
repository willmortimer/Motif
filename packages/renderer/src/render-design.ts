import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type {
  DesignDefinition,
  NormalizedArtifact,
  RenderRequest,
} from "@motif/core";
import type { ConstructionGraph } from "@motif/geometry";

import {
  adaptRenderOutput,
  isSvgAdapterId,
  resolveAdapterId,
  resolveAdapterOutputKind,
} from "./adapters.ts";
import { normalizePng } from "./normalize-raster.ts";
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
  /** Present when the design module returned a construction graph with SVG. */
  construction?: ConstructionGraph;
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
  const bundle = splitRenderBundle(output);
  const rawSvg = adaptRenderOutput(bundle.svgPayload, adapterId);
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
    ...(bundle.construction !== undefined
      ? { construction: bundle.construction }
      : {}),
  };
}

function splitRenderBundle(output: unknown): {
  svgPayload: unknown;
  construction?: ConstructionGraph;
} {
  if (!isRecord(output)) {
    return { svgPayload: output };
  }
  const svg = output.svg;
  if (typeof svg !== "string") {
    return { svgPayload: output };
  }
  const construction = output.construction;
  return {
    svgPayload: svg,
    ...(isConstructionGraph(construction) ? { construction } : {}),
  };
}

function isConstructionGraph(value: unknown): value is ConstructionGraph {
  if (!isRecord(value)) {
    return false;
  }
  if (value.schemaVersion !== 1) {
    return false;
  }
  return Array.isArray(value.nodes);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export type Canvas2dDrawFn = (
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
) => void;

interface CanvasDrawModule {
  runCanvas2dDraw: (
    draw: Canvas2dDrawFn,
    width: number,
    height: number,
    pixelRatio?: number,
  ) => Uint8Array;
}

const CANVAS_DRAW_SPECIFIER = "@motif/adapter-canvas/draw";
let canvasDrawModule: CanvasDrawModule | undefined;

/**
 * Load `@motif/adapter-canvas/draw` when a canvas design renders.
 * `renderDesign` stays synchronous for SVG callers, so this uses Node's
 * synchronous `require` of that subpath instead of async `import()`.
 * The draw module does not import this package.
 */
function importCanvasDraw(): CanvasDrawModule {
  if (canvasDrawModule !== undefined) {
    return canvasDrawModule;
  }
  const parents = canvasDrawParents();
  let lastError: unknown;
  for (const parent of parents) {
    try {
      const loaded = createRequire(parent)(CANVAS_DRAW_SPECIFIER) as CanvasDrawModule;
      canvasDrawModule = loaded;
      return loaded;
    } catch (error) {
      lastError = error;
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(
    `Adapter "canvas-2d" requires @motif/adapter-canvas (${detail}).`,
  );
}

function canvasDrawParents(): string[] {
  const parents = [import.meta.url];
  try {
    const packageJson = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../package.json",
    );
    parents.push(pathToFileURL(packageJson).href);
  } catch {
    // import.meta.url is still a valid require parent when it is a file URL.
  }
  return parents;
}

function requireCanvas2dDraw(output: unknown): Canvas2dDrawFn {
  if (typeof output !== "function") {
    throw new Error(
      'Adapter "canvas-2d" expects render() to return a draw function',
    );
  }
  return output as Canvas2dDrawFn;
}

/**
 * Run a canvas-2d draw callback on the adapter's node-canvas surface.
 */
export function runCanvas2dDraw(
  draw: Canvas2dDrawFn,
  width: number,
  height: number,
  pixelRatio = 1,
): Uint8Array {
  return importCanvasDraw().runCanvas2dDraw(draw, width, height, pixelRatio);
}

/**
 * Render a design through `@motif/adapter-canvas`. The package must be installed.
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
