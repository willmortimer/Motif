import type { VariantSummary } from "@motif/project";

export interface GalleryDesignSummary {
  id: string;
  title: string;
  sourcePath: string;
  adapter?: string;
  variants: Array<
    VariantSummary & {
      args?: Record<string, string | number | boolean>;
    }
  >;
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
  wordmarks: Record<string, string>;
  lockups: Record<string, string>;
  themes: {
    default: string;
    available: string[];
  };
  contexts: Record<string, string>;
  exportProfiles: Record<string, string>;
}

export interface GalleryFontSummary {
  family: string;
  source: string;
  weight?: string | number;
  style?: string;
}

export interface DesignsApiResponse {
  projectRoot: string;
  designs: GalleryDesignSummary[];
  boards: GalleryBoardSummary[];
  identities: GalleryIdentitySummary[];
  fonts: GalleryFontSummary[];
}

export interface RenderApiMeta {
  designId: string;
  variantId: string;
  width: number;
  height: number;
  hash: string;
}
