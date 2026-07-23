import type {
  BoardDefinition,
  DesignDefinition,
  MotifConfig,
  VariantDefinition,
  VariantMatrixDefinition,
  VariantStatus,
} from "@motif/core";

export interface MotifProject {
  readonly root: string;
  readonly configPath: string | undefined;
  readonly config: MotifConfig;
  readonly cacheDir: string;
  readonly outputDir: string;
  readonly designs: ReadonlyMap<string, LoadedDesign>;
  readonly boards: ReadonlyMap<string, LoadedBoard>;
}

export interface LoadedDesign {
  readonly id: string;
  readonly title: string;
  readonly sourcePath: string;
  readonly definition: DesignDefinition;
  readonly variants: readonly LoadedVariant[];
  readonly matrices: readonly VariantMatrixDefinition[];
}

export interface LoadedBoard {
  readonly id: string;
  readonly title: string;
  readonly sourcePath: string;
  readonly definition: BoardDefinition;
}

export interface LoadedVariant {
  readonly id: string;
  readonly title?: string;
  readonly group?: string;
  readonly tags?: readonly string[];
  readonly status?: VariantStatus;
  readonly args?: Record<string, unknown>;
  readonly seed?: number;
  readonly time?: number;
  readonly frame?: number;
  readonly source: "export" | "matrix";
  readonly exportName?: string;
  readonly matrixId?: string;
}

export interface DesignSummary {
  readonly id: string;
  readonly title: string;
  readonly sourcePath: string;
  readonly variantCount: number;
}

export interface VariantSummary {
  readonly id: string;
  readonly title?: string;
  readonly group?: string;
  readonly tags?: readonly string[];
  readonly status?: VariantStatus;
  readonly source: "export" | "matrix";
  readonly exportName?: string;
  readonly matrixId?: string;
}

export interface BoardSummary {
  readonly id: string;
  readonly title: string;
  readonly sourcePath: string;
}
