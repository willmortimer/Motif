import type { Config, PluginConfig } from "svgo";

/**
 * Named SVGO profiles for Motif exports.
 * Optimization always returns a new string; canonical design sources are never rewritten.
 */
export const SVG_OPTIMIZE_PROFILES = [
  "editable-master",
  "production-logo",
  "favicon",
  "embedded-component",
  "board",
  "archival",
] as const;

export type SvgOptimizeProfile = (typeof SVG_OPTIMIZE_PROFILES)[number];

export function isSvgOptimizeProfile(value: string): value is SvgOptimizeProfile {
  return (SVG_OPTIMIZE_PROFILES as readonly string[]).includes(value);
}

/** Profiles that may minify / strip authoring chrome. */
export const PRODUCTION_SVG_PROFILES: ReadonlySet<SvgOptimizeProfile> = new Set([
  "production-logo",
  "favicon",
  "embedded-component",
  "board",
  "archival",
]);

function productionPlugins(overrides: {
  cleanupIds?: boolean;
  convertPathData?: boolean | { floatPrecision?: number };
  removeMetadata?: boolean;
  floatPrecision?: number;
}): PluginConfig[] {
  const convertPathData =
    overrides.convertPathData === undefined
      ? true
      : overrides.convertPathData;
  return [
    {
      name: "preset-default",
      params: {
        overrides: {
          cleanupIds: overrides.cleanupIds ?? true,
          convertPathData,
          convertShapeToPath: false,
          removeMetadata: overrides.removeMetadata ?? true,
          // Comments and scripts are stripped for production delivery.
          removeComments: true,
        },
      },
    },
    "removeScripts",
    {
      name: "removeAttrs",
      params: {
        attrs: "on.*",
      },
    },
  ] as PluginConfig[];
}

/**
 * Build an SVGO config for a named Motif profile.
 *
 * `editable-master` must not rewrite path data or remove non-script comments.
 */
export function svgoConfigForProfile(profile: SvgOptimizeProfile): Config {
  switch (profile) {
    case "editable-master":
      return {
        multipass: false,
        plugins: [
          {
            name: "preset-default",
            params: {
              overrides: {
                // Preserve authoring geometry and commentary.
                convertPathData: false,
                convertShapeToPath: false,
                removeComments: false,
                cleanupIds: false,
                collapseGroups: false,
                mergePaths: false,
                removeUselessDefs: false,
                removeUnknownsAndDefaults: false,
                removeUselessStrokeAndFill: false,
                minifyStyles: false,
                sortAttrs: false,
              },
            },
          },
          // Scripts / handlers are not authoring structure.
          "removeScripts",
          {
            name: "removeAttrs",
            params: {
              attrs: "on.*",
            },
          },
        ] as PluginConfig[],
      };
    case "production-logo":
      return {
        multipass: true,
        plugins: productionPlugins({}),
      };
    case "favicon":
      return {
        multipass: true,
        plugins: productionPlugins({
          convertPathData: { floatPrecision: 2 },
        }),
      };
    case "embedded-component":
      return {
        multipass: true,
        plugins: productionPlugins({
          // Keep ids stable for host documents; callers namespace on embed.
          cleanupIds: false,
        }),
      };
    case "board":
      return {
        multipass: true,
        plugins: productionPlugins({
          cleanupIds: false,
          convertPathData: { floatPrecision: 3 },
        }),
      };
    case "archival":
      return {
        multipass: true,
        plugins: productionPlugins({
          // Keep document metadata for long-term archives.
          removeMetadata: false,
          cleanupIds: false,
        }),
      };
  }
}
