export const BUILTIN_BOARD_IDS = [
  "brand-theme",
  "contact-sheet",
  "identity-comparison",
  "safe-area",
  "app-mockup",
] as const;

export type BuiltinBoardId = (typeof BUILTIN_BOARD_IDS)[number];

export function isBuiltinBoardId(id: string): id is BuiltinBoardId {
  return (BUILTIN_BOARD_IDS as readonly string[]).includes(id);
}

export { composeBrandThemeBoard } from "./brand-theme.ts";
export type {
  BrandThemeBoardInput,
  BrandThemeSwatch,
} from "./brand-theme.ts";
export { composeContactSheetBoard } from "./contact-sheet.ts";
export type {
  ContactSheetBoardInput,
  ContactSheetCell,
} from "./contact-sheet.ts";
export { composeIdentityComparisonBoard } from "./identity-comparison.ts";
export type {
  IdentityComparisonBoardInput,
  IdentityComparisonPanel,
} from "./identity-comparison.ts";
export { composeSafeAreaBoard } from "./safe-area.ts";
export type { SafeAreaBoardInput } from "./safe-area.ts";
export { composeAppMockupBoard } from "./app-mockup.ts";
export type { AppMockupBoardInput } from "./app-mockup.ts";
export { collectPaletteSwatches } from "./palette.ts";
export {
  escapeXml,
  markGroup,
  readSvgSize,
  svgDocument,
  svgInnerContent,
} from "./svg-utils.ts";
