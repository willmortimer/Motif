export const CONFIG_FILENAMES = [
  "motif.config.ts",
  "motif.config.mjs",
  "motif.config.js",
] as const;

export const DEFAULT_DESIGN_GLOBS = [
  "designs/**/*.design.{ts,tsx,js,mjs}",
  "designs/**/*.svg",
] as const;

export const DEFAULT_BOARD_GLOBS = [
  "designs/boards/**/*.board.{ts,tsx}",
] as const;

export const DEFAULT_IDENTITY_GLOBS = [
  "designs/**/*.identity.{ts,tsx}",
] as const;

export const DEFAULT_CACHE_DIR = ".motif/cache";
export const DEFAULT_OUTPUT_DIR = ".motif/output";
