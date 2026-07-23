import type { ArgDefinition, DesignDefinition } from "@motif/core";

import type { BrandThemeSwatch } from "./brand-theme.ts";

function isColorArg(
  definition: ArgDefinition,
): definition is Extract<ArgDefinition, { type: "color" }> {
  return definition.type === "color";
}

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value);
}

/**
 * Collect named palette swatches from design color args and variant overrides.
 */
export function collectPaletteSwatches(
  design: DesignDefinition,
  variantArgs?: Record<string, unknown>,
): BrandThemeSwatch[] {
  const swatches: BrandThemeSwatch[] = [];
  const seen = new Set<string>();

  const push = (name: string, hex: string) => {
    const key = `${name}:${hex.toLowerCase()}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    swatches.push({ name, hex });
  };

  for (const [name, definition] of Object.entries(design.args)) {
    if (!isColorArg(definition)) {
      continue;
    }
    const override = variantArgs?.[name];
    const hex = isHexColor(override) ? override : definition.default;
    push(name, hex);
  }

  // Surface distinct variant color overrides as additional named chips when useful.
  if (variantArgs) {
    for (const [name, value] of Object.entries(variantArgs)) {
      if (!isHexColor(value)) {
        continue;
      }
      const arg = design.args[name];
      if (arg && isColorArg(arg) && arg.default.toLowerCase() === value.toLowerCase()) {
        continue;
      }
      if (arg && isColorArg(arg)) {
        continue;
      }
      push(name, value);
    }
  }

  if (swatches.length === 0) {
    push("foreground", "#111111");
    push("background", "#ffffff");
  }

  return swatches;
}
