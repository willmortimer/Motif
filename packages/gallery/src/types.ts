export type GalleryArgValue = number | string | boolean;

export interface GalleryConstructionNodeBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface GalleryConstructionNode {
  readonly id: string;
  readonly label: string;
  readonly bounds?: GalleryConstructionNodeBounds;
  /** Numeric construction parameters when present on the service graph. */
  readonly parameters?: Readonly<Record<string, number>>;
}

export interface GalleryConstructionGraph {
  readonly nodes: readonly GalleryConstructionNode[];
  readonly relationships?: readonly string[];
}

export interface GalleryVariant {
  id: string;
  title?: string;
  group?: string;
  tags?: readonly string[];
  status?: string;
  source: "export" | "matrix";
  exportName?: string;
  matrixId?: string;
  /** Exposed render parameters when present on the designs API payload. */
  args?: Record<string, GalleryArgValue>;
}

export interface GalleryDesign {
  id: string;
  title: string;
  sourcePath: string;
  adapter?: string;
  variants: GalleryVariant[];
  construction?: GalleryConstructionGraph;
  args?: Record<string, GalleryArgValue>;
  canvas: {
    width: number;
    height: number;
    pixelRatio?: number;
    /** SVG user-space viewBox when known; defaults to `[0,0,width,height]` in the viewport. */
    viewBox?: readonly [number, number, number, number];
  };
}

export interface GalleryBoard {
  id: string;
  title: string;
  kind: "builtin" | "project";
  sourcePath?: string;
}

export interface GalleryReference {
  id: string;
  title?: string;
}

/** Reference row from POST /api/v1/references/list. */
export interface ServiceReferenceRecord {
  schemaVersion: number;
  id: string;
  sha256: string;
  mediaType: string;
  role: string;
  importance: string;
  group: string;
  description: string;
  packId: string | null;
  kind: string;
}

export interface OpticalMeasurementRecord {
  name: string;
  value: number | null;
  unit: string;
  certainty: string;
  detail?: Record<string, unknown>;
}

export interface OpticalStudyStopRecord {
  parameter: string;
  value: number | string | boolean;
  artifactSha256: string;
  measurements: readonly OpticalMeasurementRecord[];
}

export interface OpticalStudyResponse {
  schemaVersion: number;
  designId: string;
  parameter: string;
  stops: readonly OpticalStudyStopRecord[];
  operation?: string;
  selector?: string;
  contactSheetArtifactId?: string | null;
}

export interface GalleryIdentity {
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

export interface GalleryFont {
  family: string;
  source: string;
  weight?: string | number;
  style?: string;
}

export interface DesignsResponse {
  projectRoot: string;
  designs: GalleryDesign[];
  boards: GalleryBoard[];
  identities: GalleryIdentity[];
  fonts: GalleryFont[];
  /** Present when the designs API includes project references. */
  references?: readonly GalleryReference[];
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
