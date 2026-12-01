import {
  getBoard,
  getDesign,
  loadProject,
  type LoadedDesign,
  type MotifProject,
} from "@motif/project";
import {
  collectPaletteSwatches,
  composeAppMockupBoard,
  composeBrandThemeBoard,
  composeContactSheetBoard,
  composeIdentityComparisonBoard,
  composeSafeAreaBoard,
  isBuiltinBoardId,
  normalizeSvg,
  renderBoard,
  renderDesign,
  type BoardDesignSource,
  type BuiltinBoardId,
} from "@motif/renderer";
import { hashContent } from "@motif/core";

export interface BoardQuery {
  design?: string;
  designs?: string;
}

export function parseBoardSelector(selector: string | undefined): BoardQuery {
  if (selector === undefined || selector.trim() === "") {
    return {};
  }
  const params = new URLSearchParams(selector);
  const query: BoardQuery = {};
  const design = params.get("design");
  const designs = params.get("designs");
  if (design !== null && design.length > 0) {
    query.design = design;
  }
  if (designs !== null && designs.length > 0) {
    query.designs = designs;
  }
  return query;
}

function requireDesign(project: MotifProject, designId: string): LoadedDesign {
  const design = getDesign(project, designId);
  if (!design) {
    throw new Error(`Design not found: ${designId}`);
  }
  return design;
}

function toDesignSource(design: LoadedDesign): BoardDesignSource {
  return {
    definition: design.definition,
    variants: design.variants.map((variant) => ({
      id: variant.id,
      ...(variant.args !== undefined ? { args: variant.args } : {}),
      ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
      ...(variant.time !== undefined ? { time: variant.time } : {}),
      ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
    })),
  };
}

function designMap(project: MotifProject): Map<string, BoardDesignSource> {
  return new Map(
    [...project.designs.entries()].map(([id, design]) => [
      id,
      toDesignSource(design),
    ]),
  );
}

function pickVariantId(
  design: LoadedDesign,
  preferred?: string,
): string | undefined {
  if (preferred) {
    if (!design.variants.some((variant) => variant.id === preferred)) {
      throw new Error(`Variant not found: ${design.id}/${preferred}`);
    }
    return preferred;
  }
  const primary = design.variants.find((variant) => variant.id === "Primary");
  if (primary) {
    return primary.id;
  }
  return design.variants[0]?.id;
}

function renderDesignSvg(
  design: LoadedDesign,
  variantId: string | undefined,
): string {
  const variant =
    variantId === undefined
      ? undefined
      : design.variants.find((entry) => entry.id === variantId);

  const rendered = renderDesign({
    design: design.definition,
    ...(variant?.args !== undefined ? { variantArgs: variant.args } : {}),
    request: {
      designId: design.id,
      ...(variantId !== undefined ? { variantId } : {}),
      ...(variant?.seed !== undefined ? { seed: variant.seed } : {}),
      ...(variant?.time !== undefined ? { time: variant.time } : {}),
      ...(variant?.frame !== undefined ? { frame: variant.frame } : {}),
    },
  }).svg;
  if (!rendered) {
    throw new Error(`Render produced no SVG: ${design.id}/${variantId ?? "default"}`);
  }
  return rendered;
}

function parseTarget(target: string): { designId: string; variantId?: string } {
  const slashIndex = target.indexOf("/");
  if (slashIndex === -1) {
    return { designId: target };
  }
  return {
    designId: target.slice(0, slashIndex),
    variantId: target.slice(slashIndex + 1),
  };
}

function synthesizeBuiltinSvg(
  project: MotifProject,
  boardId: BuiltinBoardId,
  query: BoardQuery,
): string {
  switch (boardId) {
    case "brand-theme": {
      if (!query.design) {
        throw new Error("brand-theme requires ?design=<id>");
      }
      const design = requireDesign(project, query.design);
      const variantId = pickVariantId(design);
      const markSvg = renderDesignSvg(design, variantId);
      const variant =
        variantId === undefined
          ? undefined
          : design.variants.find((entry) => entry.id === variantId);
      const swatches = collectPaletteSwatches(
        design.definition,
        variant?.args,
      );
      return composeBrandThemeBoard({
        title: design.title,
        designId: design.id,
        markSvg,
        swatches,
        lockupLabel: design.title,
      });
    }
    case "contact-sheet": {
      if (!query.design) {
        throw new Error("contact-sheet requires ?design=<id>");
      }
      const design = requireDesign(project, query.design);
      const cells =
        design.variants.length > 0
          ? design.variants.map((variant) => ({
              id: variant.id,
              label: variant.title ?? variant.id,
              svg: renderDesignSvg(design, variant.id),
            }))
          : [
              {
                id: "default",
                label: "default",
                svg: renderDesignSvg(design, undefined),
              },
            ];
      return composeContactSheetBoard({
        title: design.title,
        designId: design.id,
        cells,
      });
    }
    case "identity-comparison": {
      const rawTargets =
        query.designs !== undefined
          ? query.designs.split(",").map((entry) => entry.trim()).filter(Boolean)
          : query.design
            ? [query.design]
            : [];
      if (rawTargets.length < 2) {
        throw new Error(
          "identity-comparison requires ?designs=a,b (at least two designs)",
        );
      }
      const panels = rawTargets.map((target) => {
        const { designId, variantId: explicitVariant } = parseTarget(target);
        const design = requireDesign(project, designId);
        const variantId = pickVariantId(design, explicitVariant);
        return {
          designId: design.id,
          title: design.title,
          ...(variantId !== undefined ? { variantId } : {}),
          svg: renderDesignSvg(design, variantId),
        };
      });
      return composeIdentityComparisonBoard({ panels });
    }
    case "safe-area": {
      if (!query.design) {
        throw new Error("safe-area requires ?design=<id>");
      }
      const design = requireDesign(project, query.design);
      const variantId = pickVariantId(design);
      return composeSafeAreaBoard({
        title: design.title,
        designId: design.id,
        markSvg: renderDesignSvg(design, variantId),
        ...(design.definition.canvas.background !== undefined &&
        design.definition.canvas.background !== "transparent"
          ? { background: design.definition.canvas.background }
          : {}),
      });
    }
    case "app-mockup": {
      if (!query.design) {
        throw new Error("app-mockup requires ?design=<id>");
      }
      const design = requireDesign(project, query.design);
      const variantId = pickVariantId(design);
      return composeAppMockupBoard({
        title: design.title,
        designId: design.id,
        markSvg: renderDesignSvg(design, variantId),
        productName: design.title,
      });
    }
    default: {
      const exhaustive: never = boardId;
      return exhaustive;
    }
  }
}

async function renderProjectBoardSvg(
  project: MotifProject,
  boardId: string,
): Promise<string> {
  const board = getBoard(project, boardId);
  if (!board) {
    throw new Error(`Board not found: ${boardId}`);
  }

  const result = await renderBoard({
    board: board.definition,
    designs: designMap(project),
  });
  return result.svg;
}

export async function renderBoardSvgForProject(
  project: MotifProject,
  boardId: string,
  query: BoardQuery = {},
): Promise<string> {
  if (isBuiltinBoardId(boardId)) {
    return synthesizeBuiltinSvg(project, boardId, query);
  }
  return renderProjectBoardSvg(project, boardId);
}

export async function renderBoardArtifact(input: {
  projectRoot: string;
  boardId: string;
  selector?: string;
}): Promise<{ svg: string; sha256: string }> {
  const project = await loadProject(input.projectRoot);
  const query = parseBoardSelector(input.selector);
  const svg = await renderBoardSvgForProject(project, input.boardId, query);
  const normalized = normalizeSvg(svg);
  const sha256 = hashContent(normalized.svg);
  return { svg: normalized.svg, sha256 };
}