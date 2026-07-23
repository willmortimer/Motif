import type {
  FontRegistry,
  RenderContext,
  RenderContextCanvas,
  ResolvedAsset,
} from "./types.ts";

/** Deterministic PRNG; returns values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const emptyFonts: FontRegistry = {
  list() {
    return [];
  },
  get() {
    return undefined;
  },
};

function defaultAsset(path: string): ResolvedAsset {
  return {
    path,
    absolutePath: path,
  };
}

export type CreateRenderContextInput<TArgs> = {
  args: TArgs;
  canvas: Partial<RenderContextCanvas> &
    Pick<RenderContextCanvas, "width" | "height">;
  seed?: number;
  time?: number;
  frame?: number;
  fps?: number;
  random?: () => number;
  asset?: (path: string) => ResolvedAsset;
  fonts?: FontRegistry;
  signal?: AbortSignal;
};

/**
 * Fill render-context defaults (seed/time/frame/fps + mulberry32 `random`).
 */
export function createRenderContext<TArgs>(
  partial: CreateRenderContextInput<TArgs>,
): RenderContext<TArgs> {
  const seed = partial.seed ?? 0;
  const time = partial.time ?? 0;
  const frame = partial.frame ?? 0;
  const fps = partial.fps ?? 60;
  const random = partial.random ?? mulberry32(seed);

  return {
    args: partial.args,
    canvas: {
      width: partial.canvas.width,
      height: partial.canvas.height,
      pixelRatio: partial.canvas.pixelRatio ?? 1,
    },
    seed,
    time,
    frame,
    fps,
    random,
    asset: partial.asset ?? defaultAsset,
    fonts: partial.fonts ?? emptyFonts,
    signal: partial.signal ?? new AbortController().signal,
  };
}
