import { parseSelector } from "@motif/core";
import {
  resolveSelector,
  type MotifProject,
  type SelectorMatch,
} from "@motif/project";

import { ExitCode } from "./exit-codes.ts";
import { CliError } from "./protocol.ts";

export function parseDesignSelector(selector: string): {
  designId: string;
  variantId?: string;
} {
  let parsed;
  try {
    parsed = parseSelector(selector);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  if (parsed.kind !== "design") {
    throw new CliError(
      `Expected a design/variant selector, got "${selector}"`,
      ExitCode.Usage,
    );
  }

  return {
    designId: parsed.designId,
    ...(parsed.variantId !== undefined ? { variantId: parsed.variantId } : {}),
  };
}

function matchSummaries(matches: readonly SelectorMatch[]) {
  return matches.map((match) => ({
    designId: match.designId,
    variantId: match.variantId,
  }));
}

/**
 * Resolve a selector to exactly one design/variant match.
 * Used by render / inspect for `design/variant`, `tag:`, and `status:`.
 */
export function requireSingleSelectorMatch(
  project: MotifProject,
  selector: string,
): SelectorMatch {
  let parsed;
  try {
    parsed = parseSelector(selector);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  if (parsed.kind === "design" && parsed.variantId === undefined) {
    throw new CliError(
      `Selector "${selector}" is design-only; use design/variant, tag:<tag>, or status:<status>`,
      ExitCode.Usage,
    );
  }

  let matches;
  try {
    matches = resolveSelector(project, selector).matches;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  if (matches.length === 0) {
    throw new CliError(
      `No matches for selector: ${selector}`,
      ExitCode.DesignDiscovery,
      {
        selector,
        matches: [],
      },
    );
  }

  if (matches.length > 1) {
    throw new CliError(
      `Selector "${selector}" matches ${matches.length} variants; use a more specific selector`,
      ExitCode.Usage,
      {
        selector,
        matches: matchSummaries(matches),
      },
    );
  }

  const match = matches[0];
  if (match === undefined) {
    throw new CliError(
      `No matches for selector: ${selector}`,
      ExitCode.DesignDiscovery,
      {
        selector,
        matches: [],
      },
    );
  }
  return match;
}
