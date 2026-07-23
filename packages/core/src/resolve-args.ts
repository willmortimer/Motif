import type { ArgDefinition, DesignDefinition } from "./types.ts";

function hasDefault(
  def: ArgDefinition,
): def is ArgDefinition & { default: unknown } {
  return "default" in def && def.default !== undefined;
}

/**
 * Merge design arg defaults → variant args → overrides.
 * Later layers win; keys without a default remain absent until set.
 */
export function resolveArgs(
  design: Pick<DesignDefinition, "args">,
  variantArgs?: Record<string, unknown>,
  overrideArgs?: Record<string, unknown>,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};

  for (const [key, def] of Object.entries(design.args)) {
    if (hasDefault(def)) {
      resolved[key] = def.default;
    }
  }

  if (variantArgs !== undefined) {
    Object.assign(resolved, variantArgs);
  }

  if (overrideArgs !== undefined) {
    Object.assign(resolved, overrideArgs);
  }

  return resolved;
}
