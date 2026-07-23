import {
  getDesign,
  listDesigns,
  listVariants,
  loadProject,
  type MotifProject,
} from "@motif/project";
import { renderDesign } from "@motif/renderer";

import type { DesignsApiResponse, GalleryDesignSummary } from "./types.ts";

export async function loadMotifProject(root?: string): Promise<MotifProject> {
  return loadProject(root);
}

export function buildDesignsResponse(project: MotifProject): DesignsApiResponse {
  const designs: GalleryDesignSummary[] = listDesigns(project).map((summary) => {
    const design = getDesign(project, summary.id);
    if (!design) {
      throw new Error(`Design missing after discovery: ${summary.id}`);
    }

    return {
      id: summary.id,
      title: summary.title,
      sourcePath: summary.sourcePath,
      variants: listVariants(project, summary.id),
      canvas: {
        width: design.definition.canvas.width,
        height: design.definition.canvas.height,
        ...(design.definition.canvas.pixelRatio !== undefined
          ? { pixelRatio: design.definition.canvas.pixelRatio }
          : {}),
      },
    };
  });

  return {
    projectRoot: project.root,
    designs,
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
