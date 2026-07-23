export {
  DEFAULT_BOARD_GLOBS,
  DEFAULT_CACHE_DIR,
  DEFAULT_DESIGN_GLOBS,
  DEFAULT_OUTPUT_DIR,
} from "./constants.ts";

export {
  getBoard,
  getDesign,
  listBoards,
  listDesigns,
  listVariants,
  loadProject,
} from "./load-project.ts";

export {
  resolveSelector,
  type ResolveSelectorResult,
  type SelectorMatch,
} from "./resolve-selector.ts";

export { resolveProjectRoot, resolveUserPath } from "./resolve-root.ts";

export type {
  BoardSummary,
  DesignSummary,
  LoadedBoard,
  LoadedDesign,
  LoadedVariant,
  MotifProject,
  VariantSummary,
} from "./types.ts";
