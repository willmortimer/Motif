export {
  adaptRenderOutput,
  hasAdapter,
  isSvgAdapterId,
  listRegisteredAdapters,
  registerAdapter,
  resolveAdapterId,
  resolveAdapterOutputKind,
  type AdapterId,
  type AdapterOutputKind,
  type AdaptRenderOutput,
  type BuiltinSvgAdapterId,
  type GenerativeAdapterId,
  type OptionalSvgAdapterId,
  type RasterAdapterId,
  type RegisterAdapterOptions,
  type SvgAdapterId,
} from "./adapters.ts";
export {
  adaptStorybookCsf,
  evaluateStoryOutput,
  isCsfStoryObject,
  type CsfStoryObject,
} from "./adapt-storybook-csf.ts";
export {
  renderCanvas2dDesign,
  runCanvas2dDraw,
  type Canvas2dDrawFn,
} from "./canvas-2d.ts";
export { normalizePng, type NormalizeRasterResult } from "./normalize-raster.ts";
export {
  resolveDesignRenderContext,
  type ResolvedRenderContext,
} from "./render-context.ts";
export {
  BUILTIN_BOARD_IDS,
  collectPaletteSwatches,
  composeBrandThemeBoard,
  composeContactSheetBoard,
  composeIdentityComparisonBoard,
  escapeXml,
  isBuiltinBoardId,
  markGroup,
  readSvgSize,
  svgDocument,
  svgInnerContent,
  type BrandThemeBoardInput,
  type BrandThemeSwatch,
  type BuiltinBoardId,
  type ContactSheetBoardInput,
  type ContactSheetCell,
  type IdentityComparisonBoardInput,
  type IdentityComparisonPanel,
} from "./boards/index.ts";
export { normalizeSvg, type NormalizeSvgResult } from "./normalize.ts";
export {
  encodePngToWebp,
  rasterizeSvgToPng,
  rasterizeSvgToWebp,
  type RasterFormat,
  type RasterizeSvgOptions,
  type RasterizedImage,
} from "./rasterize.ts";
export {
  diffNormalizedBounds,
  diffPngImages,
  diffSvgBounds,
  type BoundsDiffMetrics,
  type BoundsDiffResult,
  type BoundsSnapshot,
  type ImageDiffMode,
  type RasterDiffMetrics,
  type RasterDiffResult,
} from "./image-diff.ts";
export {
  renderBoard,
  type BoardDesignSource,
  type RenderBoardOptions,
  type RenderBoardResult,
} from "./render-board.ts";
export {
  exportAppIcon,
  exportMark,
  EXPORT_RECIPES,
  isExportRecipe,
  type ExportAppIconOptions,
  type ExportAppIconResult,
  type ExportMarkOptions,
  type ExportMarkResult,
  type ExportRecipe,
} from "./export.ts";
export {
  renderDesign,
  type RenderDesignOptions,
  type RenderDesignResult,
} from "./render-design.ts";
export {
  validateArtifact,
  validateSvg,
  type ValidateArtifactInput,
  type ValidatePolicies,
  type ValidateResult,
  type ValidationIssue,
  type ValidationSeverity,
} from "./validate.ts";
export {
  isSvgString,
  isVNode,
  serializeVNode,
  type VNode,
} from "./vnode.ts";
