export interface GalleryVariant {
  id: string;
  title?: string;
  group?: string;
  tags?: readonly string[];
  status?: string;
  source: "export" | "matrix";
  exportName?: string;
  matrixId?: string;
}

export interface GalleryDesign {
  id: string;
  title: string;
  sourcePath: string;
  adapter?: string;
  variants: GalleryVariant[];
  canvas: {
    width: number;
    height: number;
    pixelRatio?: number;
  };
}

export interface GalleryBoard {
  id: string;
  title: string;
  kind: "builtin" | "project";
  sourcePath?: string;
}

export interface DesignsResponse {
  projectRoot: string;
  designs: GalleryDesign[];
  boards: GalleryBoard[];
}

export type BackgroundMode = "transparent" | "light" | "dark" | "custom";

export interface GalleryItem {
  designId: string;
  variantId: string;
  designTitle: string;
  variantTitle?: string;
  selector: string;
}

export interface PreviewOptions {
  background: BackgroundMode;
  customColor: string;
  actualSize: boolean;
}

export const DEFAULT_PREVIEW_OPTIONS: PreviewOptions = {
  background: "transparent",
  customColor: "#f5f0e8",
  actualSize: false,
};
