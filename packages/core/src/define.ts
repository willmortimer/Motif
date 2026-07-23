import type {
  BoardDefinition,
  DesignDefinition,
  MotifConfig,
  VariantDefinition,
  VariantMatrixDefinition,
} from "./types.ts";

/** Identity helper for design module metadata. */
export function defineDesign<TArgs = Record<string, unknown>>(
  def: DesignDefinition<TArgs>,
): DesignDefinition<TArgs> {
  return def;
}

/** Identity helper for a named variant export. */
export function defineVariant(def: VariantDefinition): VariantDefinition {
  return def;
}

/** Identity helper for a cartesian variant matrix. */
export function variantMatrix(
  def: VariantMatrixDefinition,
): VariantMatrixDefinition {
  return def;
}

/** Identity helper for a board module. */
export function defineBoard(def: BoardDefinition): BoardDefinition {
  return def;
}

/** Identity helper for `motif.config.ts`. */
export function defineConfig(def: MotifConfig): MotifConfig {
  return def;
}
