import {
  getDesign,
  getIdentity,
  listBoards,
  listDesigns,
  listIdentities,
  loadProject,
  type MotifProject,
} from "@motif/project";
import { BUILTIN_BOARD_IDS, renderDesign } from "@motif/renderer";

import type {
  DesignsApiResponse,
  GalleryBoardSummary,
  GalleryDesignSummary,
  GalleryIdentitySummary,
} from "./types.ts";

function exposedParameterValues(
  definitionArgs: Record<string, { default?: unknown }> | undefined,
  variantArgs: Record<string, unknown> | undefined,
): Record<string, string | number | boolean> | undefined {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, definition] of Object.entries(definitionArgs ?? {})) {
    const override = variantArgs?.[key];
    const value = override !== undefined ? override : definition?.default;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[key] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function adapterId(adapter: unknown): string | undefined {
  if (typeof adapter === "string") {
    return adapter;
  }
  if (
    adapter &&
    typeof adapter === "object" &&
    "id" in adapter &&
    typeof (adapter as { id: unknown }).id === "string"
  ) {
    return (adapter as { id: string }).id;
  }
  return undefined;
}

function builtinBoardTitle(id: string): string {
  switch (id) {
    case "brand-theme":
      return "Brand theme";
    case "contact-sheet":
      return "Contact sheet";
    case "identity-comparison":
      return "Identity comparison";
    case "safe-area":
      return "Safe area";
    case "app-mockup":
      return "App mockup";
    default:
      return id;
  }
}

export function buildGalleryBoards(project: MotifProject): GalleryBoardSummary[] {
  const projectBoards: GalleryBoardSummary[] = listBoards(project).map((board) => ({
    id: board.id,
    title: board.title,
    kind: "project" as const,
    sourcePath: board.sourcePath,
  }));

  const builtins: GalleryBoardSummary[] = BUILTIN_BOARD_IDS.map((id) => ({
    id,
    title: builtinBoardTitle(id),
    kind: "builtin" as const,
  }));

  return [...builtins, ...projectBoards];
}

export async function loadMotifProject(root?: string): Promise<MotifProject> {
  return loadProject(root);
}

export function buildDesignsResponse(project: MotifProject): DesignsApiResponse {
  const designs: GalleryDesignSummary[] = listDesigns(project).map((summary) => {
    const design = getDesign(project, summary.id);
    if (!design) {
      throw new Error(`Design missing after discovery: ${summary.id}`);
    }

    const adapter = adapterId(design.definition.adapter);

    return {
      id: summary.id,
      title: summary.title,
      sourcePath: summary.sourcePath,
      ...(adapter !== undefined ? { adapter } : {}),
      variants: design.variants.map((variant) => {
        const args = exposedParameterValues(
          design.definition.args,
          variant.args,
        );
        return {
          id: variant.id,
          source: variant.source,
          ...(variant.title !== undefined ? { title: variant.title } : {}),
          ...(variant.group !== undefined ? { group: variant.group } : {}),
          ...(variant.tags !== undefined ? { tags: variant.tags } : {}),
          ...(variant.status !== undefined ? { status: variant.status } : {}),
          ...(variant.exportName !== undefined
            ? { exportName: variant.exportName }
            : {}),
          ...(variant.matrixId !== undefined
            ? { matrixId: variant.matrixId }
            : {}),
          ...(args !== undefined ? { args } : {}),
        };
      }),
      canvas: {
        width: design.definition.canvas.width,
        height: design.definition.canvas.height,
        ...(design.definition.canvas.pixelRatio !== undefined
          ? { pixelRatio: design.definition.canvas.pixelRatio }
          : {}),
      },
    };
  });

  const identities: GalleryIdentitySummary[] = listIdentities(project).map(
    (summary) => {
      const identity = getIdentity(project, summary.id);
      if (!identity) {
        throw new Error(`Identity missing after discovery: ${summary.id}`);
      }

      return {
        id: summary.id,
        title: summary.title,
        sourcePath: summary.sourcePath,
        marks: { ...identity.definition.marks },
        wordmarks: { ...identity.definition.wordmarks },
        lockups: { ...identity.definition.lockups },
        themes: {
          default: identity.definition.themes.default,
          available: [...identity.definition.themes.available],
        },
        contexts: { ...identity.definition.contexts },
        exportProfiles: { ...identity.definition.exportProfiles },
      };
    },
  );

  const fonts =
    project.config.fonts?.map((font) => ({
      family: font.family,
      source: font.source,
      ...(font.weight !== undefined ? { weight: font.weight } : {}),
      ...(font.style !== undefined ? { style: font.style } : {}),
    })) ?? [];

  return {
    projectRoot: project.root,
    designs,
    boards: buildGalleryBoards(project),
    identities,
    fonts,
  };
}

export async function fetchDesignsForRoot(
  root?: string,
): Promise<DesignsApiResponse> {
  const project = await loadMotifProject(root);
  return buildDesignsResponse(project);
}

export function renderDesignVariant(
  project: MotifProject,
  designId: string,
  variantId: string,
): { svg: string; width: number; height: number; hash: string } {
  const design = getDesign(project, designId);
  if (!design) {
    throw new Error(`Design not found: ${designId}`);
  }

  const variant = design.variants.find((entry) => entry.id === variantId);
  if (!variant) {
    throw new Error(`Variant not found: ${designId}/${variantId}`);
  }

  const rendered = renderDesign({
    design: design.definition,
    ...(variant.args !== undefined ? { variantArgs: variant.args } : {}),
    request: {
      designId,
      variantId,
      ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
      ...(variant.time !== undefined ? { time: variant.time } : {}),
      ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
    },
  });

  if (!rendered.svg) {
    throw new Error(`Render produced no SVG: ${designId}/${variantId}`);
  }

  return {
    svg: rendered.svg,
    width: rendered.artifact.width,
    height: rendered.artifact.height,
    hash: rendered.artifact.hash,
  };
}
