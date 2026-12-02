/**
 * Shared Motif type contracts for designs, variants, boards, and configs.
 */

export type VariantStatus =
  | "exploratory"
  | "candidate"
  | "featured"
  | "rejected"
  | "final";

export type NetworkPolicy = "deny" | "local" | "allow";

/** Opaque adapter handle; concrete adapters live in adapter packages. */
export type AdapterReference =
  | string
  | {
      readonly id: string;
      readonly version?: string;
      readonly [key: string]: unknown;
    };

export type ArgDefinition =
  | {
      type: "number";
      default: number;
      min?: number;
      max?: number;
      step?: number;
    }
  | {
      type: "string";
      default: string;
      pattern?: string;
    }
  | {
      type: "boolean";
      default: boolean;
    }
  | {
      type: "enum";
      default: string;
      values: readonly string[];
    }
  | {
      type: "color";
      default: string;
    }
  | {
      type: "asset";
      default?: string;
      accept?: readonly string[];
    }
  | {
      type: "font";
      default: string;
      values?: readonly string[];
    }
  | {
      type: "point";
      default: {
        x: number;
        y: number;
      };
    };

export interface DesignCanvas {
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  pixelRatio?: number;
  background?: string | "transparent";
}

export interface ResolvedAsset {
  path: string;
  absolutePath: string;
  mediaType?: string;
  bytes?: Uint8Array;
}

export interface FontFaceRef {
  family: string;
  source: string;
  weight?: string | number;
  style?: string;
}

export interface FontRegistry {
  list(): readonly FontFaceRef[];
  get(family: string): FontFaceRef | undefined;
}

export interface RenderContextCanvas {
  width: number;
  height: number;
  pixelRatio: number;
}

export interface RenderContext<TArgs = Record<string, unknown>> {
  args: Readonly<TArgs>;
  canvas: RenderContextCanvas;
  seed: number;
  time: number;
  frame: number;
  fps: number;
  random(): number;
  asset(path: string): ResolvedAsset;
  fonts: FontRegistry;
  signal: AbortSignal;
}

export interface DesignDefinition<TArgs = Record<string, unknown>> {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  schemaVersion?: number;
  adapter: AdapterReference;
  canvas: DesignCanvas;
  args: Record<string, ArgDefinition>;
  policies?: string[];
  render(context: RenderContext<TArgs>): unknown;
}

export interface VariantDefinition {
  id?: string;
  title?: string;
  group?: string;
  tags?: string[];
  status?: VariantStatus;
  args?: Record<string, unknown>;
  seed?: number;
  time?: number;
  frame?: number;
}

export interface VariantMatrixDefinition {
  /** Stable matrix name used as the ID prefix (e.g. `StrokeStudy`). */
  id: string;
  title?: string;
  group?: string;
  tags?: string[];
  status?: VariantStatus;
  args: Record<string, readonly unknown[]>;
  filter?(args: Record<string, unknown>): boolean;
}

/** One cartesian cell after `expandMatrix`. */
export interface ExpandedVariant {
  id: string;
  title?: string;
  group?: string;
  tags?: string[];
  status?: VariantStatus;
  args: Record<string, unknown>;
}

export interface RenderRequest {
  designId: string;
  variantId?: string;
  args?: Record<string, unknown>;
  width?: number;
  height?: number;
  pixelRatio?: number;
  seed?: number;
  time?: number;
  frame?: number;
  fps?: number;
  background?: string | "transparent";
  network?: NetworkPolicy;
}

export interface BoardContext {
  artifact(
    designId: string,
    variantId?: string,
    request?: Partial<RenderRequest>,
  ): Promise<NormalizedArtifact>;
  asset(path: string): ResolvedAsset;
  fonts: FontRegistry;
  signal: AbortSignal;
}

export interface BoardDefinition {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  /** Design ids this board depends on (machine-readable board graph). */
  dependencies?: readonly string[];
  adapter: AdapterReference;
  canvas: DesignCanvas;
  render(context: BoardContext): unknown | Promise<unknown>;
}

export type ArtifactKind = "vector" | "raster";

/**
 * Downstream-normalized artifact metadata.
 * Full inspection payloads land in later packages; core keeps the stable identity fields.
 */
export interface NormalizedArtifact {
  kind: ArtifactKind;
  hash: string;
  width: number;
  height: number;
  path?: string;
  mediaType?: string;
  /** In-memory SVG payload for board composition (not always persisted). */
  svg?: string;
}

export interface MotifFontConfig {
  family: string;
  source: string;
  weight?: string | number;
  style?: string;
}

export interface MotifGalleryConfig {
  host?: string;
  port?: number;
  open?: boolean;
  defaultBackgrounds?: string[];
}

export interface MotifBrowserConfig {
  driver?: string;
  executablePath?: string;
}

export interface MotifCacheConfig {
  directory?: string;
}

export interface MotifRenderingConfig {
  network?: NetworkPolicy;
  pixelRatio?: number;
  timeoutMs?: number;
}

export interface MotifPolicyConfig {
  requireVector?: boolean;
  requireSquareCanvas?: boolean;
  prohibitExternalReferences?: boolean;
  prohibitEmbeddedRaster?: boolean;
  prohibitAnimation?: boolean;
  allowEmbeddedRaster?: boolean;
  previewSizes?: number[];
  [key: string]: unknown;
}

export interface MotifExportFormat {
  format: string;
  optimize?: boolean;
  sizes?: number[];
  destination?: string;
}

export interface MotifExportRecipe {
  recipe?: string;
  source?: string;
  formats?: MotifExportFormat[];
  outputs?: MotifExportFormat[] | Record<string, unknown>;
  destination?: string;
  [key: string]: unknown;
}

export interface MotifHostIntegrationConfig {
  /** Opt-in host Vite bridging (never loads host config by default). */
  mode?: "explicit";
  /** Path to host vite.config relative to project root. */
  viteConfig?: string;
  /** Extra resolve aliases merged into the Motif gallery Vite server. */
  aliases?: Record<string, string>;
}

/** Bounds for read-only host inventory discovery. */
export interface MotifDiscoveryConfig {
  /**
   * Host repository root relative to the Motif capsule (e.g. `..`).
   * When set, `include` is required and globs run with cwd at the resolved host.
   */
  hostRoot?: string;
  /** Relative include roots or globs. Default: whole project root. */
  include?: string[];
  /** Skip files larger than this many bytes. Default: 2 MiB. */
  maxFileBytes?: number;
}

export interface MotifConfig {
  designs?: string[];
  boards?: string[];
  identities?: string[];
  assets?: string[];
  fonts?: MotifFontConfig[];
  gallery?: MotifGalleryConfig;
  browser?: MotifBrowserConfig;
  network?: NetworkPolicy;
  rendering?: MotifRenderingConfig;
  cache?: MotifCacheConfig;
  policies?: Record<string, MotifPolicyConfig>;
  exports?: Record<string, MotifExportRecipe>;
  hostIntegration?: MotifHostIntegrationConfig;
  discovery?: MotifDiscoveryConfig;
}

/**
 * Parsed Motif selector.
 *
 * Grammar (shell-friendly):
 * - `design` — design id only
 * - `design/variant…` — design id + variant id (everything after the first `/`)
 * - `tag:<tag>` — all variants carrying that tag
 * - `status:<status>` — all variants with that status
 *   (`exploratory` | `candidate` | `featured` | `rejected` | `final`)
 */
export type ParsedSelector =
  | { kind: "design"; designId: string; variantId?: string }
  | { kind: "tag"; tag: string }
  | { kind: "status"; status: VariantStatus };
