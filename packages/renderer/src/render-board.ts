import {
  type BoardContext,
  type BoardDefinition,
  type DesignDefinition,
  type FontRegistry,
  type NormalizedArtifact,
  type RenderRequest,
  type ResolvedAsset,
} from "@motif/core";

import { adaptRenderOutput, resolveAdapterId } from "./adapters.ts";
import { normalizeSvg } from "./normalize.ts";
import { renderDesign } from "./render-design.ts";

export interface BoardDesignSource {
  definition: DesignDefinition;
  variants: ReadonlyArray<{
    id: string;
    args?: Record<string, unknown>;
    seed?: number;
    time?: number;
    frame?: number;
  }>;
}

export interface RenderBoardOptions {
  board: BoardDefinition;
  designs: ReadonlyMap<string, BoardDesignSource>;
  signal?: AbortSignal;
  asset?(path: string): ResolvedAsset;
  fonts?: FontRegistry;
}

export interface RenderBoardResult {
  artifact: NormalizedArtifact;
  svg: string;
}

const emptyFonts: FontRegistry = {
  list: () => [],
  get: () => undefined,
};

function missingAsset(path: string): ResolvedAsset {
  throw new Error(`Asset not found: ${path}`);
}

/**
 * Execute a board module's render() with an artifact() context backed by designs.
 */
export async function renderBoard(
  options: RenderBoardOptions,
): Promise<RenderBoardResult> {
  const {
    board,
    designs,
    signal = new AbortController().signal,
    asset = missingAsset,
    fonts = emptyFonts,
  } = options;

  const context: BoardContext = {
    signal,
    asset,
    fonts,
    async artifact(
      designId: string,
      variantId?: string,
      request: Partial<RenderRequest> = {},
    ): Promise<NormalizedArtifact> {
      const source = designs.get(designId);
      if (!source) {
        throw new Error(`Design not found for board artifact: ${designId}`);
      }

      const variant =
        variantId === undefined
          ? undefined
          : source.variants.find((entry) => entry.id === variantId);
      if (variantId !== undefined && variant === undefined) {
        throw new Error(
          `Variant not found for board artifact: ${designId}/${variantId}`,
        );
      }

      const rendered = renderDesign({
        design: source.definition,
        ...(variant?.args !== undefined ? { variantArgs: variant.args } : {}),
        request: {
          designId,
          ...(variantId !== undefined ? { variantId } : {}),
          ...(variant?.seed !== undefined ? { seed: variant.seed } : {}),
          ...(variant?.time !== undefined ? { time: variant.time } : {}),
          ...(variant?.frame !== undefined ? { frame: variant.frame } : {}),
          ...request,
        },
      });

      if (rendered.svg === undefined) {
        throw new Error(
          `Board artifact requires SVG output from design "${designId}"`,
        );
      }

      return {
        ...rendered.artifact,
        svg: rendered.svg,
      };
    },
  };

  const output = await board.render(context);
  const adapterId = resolveAdapterId(board.adapter);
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

  return { artifact, svg: normalized.svg };
}
