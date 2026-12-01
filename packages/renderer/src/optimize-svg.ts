import { optimize } from "svgo";

import {
  assertProductionOptimizeSafe,
  type OptimizeEquivalenceResult,
} from "./optimize-equivalence.ts";
import {
  isSvgOptimizeProfile,
  PRODUCTION_SVG_PROFILES,
  SVG_OPTIMIZE_PROFILES,
  svgoConfigForProfile,
  type SvgOptimizeProfile,
} from "./svgo-profiles.ts";

/** @deprecated Prefer `SvgOptimizeProfile`. Kept for existing callers/tests. */
export type SvgExportMode = "editable" | "production";

export interface OptimizeSvgOptions {
  /** Legacy mode mapped onto profiles (`editable` → editable-master). */
  mode?: SvgExportMode;
  /** Named SVGO profile. Wins over `mode` when both are set. */
  profile?: SvgOptimizeProfile;
  /**
   * When true (default for production profiles), run structural equivalence
   * checks (same viewBox, no script, no external href).
   */
  checkEquivalence?: boolean;
  /** When true, throw if equivalence checks fail. Default false. */
  throwOnEquivalenceFailure?: boolean;
}

export interface OptimizeSvgResult {
  svg: string;
  profile: SvgOptimizeProfile;
  equivalence?: OptimizeEquivalenceResult;
}

export {
  SVG_OPTIMIZE_PROFILES,
  PRODUCTION_SVG_PROFILES,
  isSvgOptimizeProfile,
  svgoConfigForProfile,
  type SvgOptimizeProfile,
};

function resolveProfile(options: OptimizeSvgOptions): SvgOptimizeProfile {
  if (options.profile !== undefined) {
    return options.profile;
  }
  if (options.mode === "editable") {
    return "editable-master";
  }
  // Default and `production` → production-logo.
  return "production-logo";
}

/**
 * Optimize an SVG string with a named SVGO profile.
 *
 * Callers pass source and receive a new optimized string. This never writes
 * back to a design module or any filesystem path.
 */
export function optimizeSvg(
  svg: string,
  options: OptimizeSvgOptions = {},
): string {
  return optimizeSvgDetailed(svg, options).svg;
}

/**
 * Same as `optimizeSvg` but returns the resolved profile and equivalence report.
 */
export function optimizeSvgDetailed(
  svg: string,
  options: OptimizeSvgOptions = {},
): OptimizeSvgResult {
  const profile = resolveProfile(options);
  const input = svg.trim();
  const config = svgoConfigForProfile(profile);
  const result = optimize(input, config);
  const optimized = result.data.trim();

  const shouldCheck =
    options.checkEquivalence ?? PRODUCTION_SVG_PROFILES.has(profile);

  if (!shouldCheck) {
    return { svg: optimized, profile };
  }

  const equivalence = assertProductionOptimizeSafe(input, optimized);
  if (
    options.throwOnEquivalenceFailure === true &&
    !equivalence.ok
  ) {
    throw new Error(
      `SVGO profile "${profile}" failed equivalence checks: ${equivalence.diagnostics.join("; ")}`,
    );
  }

  return { svg: optimized, profile, equivalence };
}
