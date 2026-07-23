import type { VariantSummary } from "@motif/project";

export interface GalleryDesignSummary {
  id: string;
  title: string;
  sourcePath: string;
  variants: VariantSummary[];
  canvas: {
    width: number;
    height: number;
    pixelRatio?: number;
  };
}

export interface DesignsApiResponse {
  projectRoot: string;
  designs: GalleryDesignSummary[];
}

export interface RenderApiMeta {
  designId: string;
  variantId: string;
  width: number;
  height: number;
  hash: string;
}
