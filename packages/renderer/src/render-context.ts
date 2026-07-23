import {
  createRenderContext,
  resolveArgs,
  type DesignDefinition,
  type RenderContext,
  type RenderRequest,
} from "@motif/core";

export interface ResolvedRenderContext<TArgs = Record<string, unknown>> {
  context: RenderContext<TArgs>;
  width: number;
  height: number;
  pixelRatio: number;
}

/**
 * Resolve args and build a render context for a design invocation.
 */
export function resolveDesignRenderContext<TArgs = Record<string, unknown>>(
  design: DesignDefinition<TArgs>,
  variantArgs?: Record<string, unknown>,
  request: Partial<RenderRequest> = {},
): ResolvedRenderContext<TArgs> {
  const args = resolveArgs(design, variantArgs, request.args) as TArgs;
  const width = request.width ?? design.canvas.width;
  const height = request.height ?? design.canvas.height;
  const pixelRatio =
    request.pixelRatio ?? design.canvas.pixelRatio ?? 1;

  const context = createRenderContext({
    args,
    canvas: { width, height, pixelRatio },
    seed: request.seed ?? 0,
    time: request.time ?? 0,
    frame: request.frame ?? 0,
    fps: request.fps ?? 60,
  });

  return { context, width, height, pixelRatio };
}
