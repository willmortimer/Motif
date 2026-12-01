import type { VariantSummary } from "@motif/project";

export interface GalleryDesignSummary {
  id: string;
  title: string;
  sourcePath: string;
  adapter?: string;
  variants: VariantSummary[];
  canvas: {
    width: number;
    height: number;
    pixelRatio?: number;
  };
}

export interface GalleryBoardSummary {
  id: string;
  title: string;
  kind: "builtin" | "project";
  sourcePath?: string;
}

export interface GalleryIdentitySummary {
  id: string;
  title: string;
  sourcePath: string;
  marks: Record<string, string>;
  contexts: Record<string, string>;
}

export interface DesignsApiResponse {
  projectRoot: string;
  designs: GalleryDesignSummary[];
  boards: GalleryBoardSummary[];
  identities: GalleryIdentitySummary[];
}

export interface RenderApiMeta {
  designId: string;
  variantId: string;
  width: number;
  height: number;
  hash: string;
}
