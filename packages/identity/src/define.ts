import { IdentityDefinitionSchema, type IdentityDefinition } from "@motif/contracts";
import { parseSelector } from "@motif/core";

import type { DefineIdentityInput } from "./types.ts";

const SELECTOR_MAP_KEYS = ["marks", "wordmarks", "lockups"] as const;

function validateSelectorMap(
  label: string,
  map: Readonly<Record<string, string>> | undefined,
): void {
  if (map === undefined) {
    return;
  }

  for (const [role, selector] of Object.entries(map)) {
    if (selector.trim().length === 0) {
      throw new Error(
        `Identity ${label}: role "${role}" requires a non-empty design selector`,
      );
    }

    try {
      parseSelector(selector);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Identity ${label}: invalid selector for role "${role}" (${message})`,
      );
    }
  }
}

function assertThemeAxes(themeAxes: DefineIdentityInput["themeAxes"]): void {
  if (themeAxes.available.length === 0) {
    throw new Error("Identity themeAxes.available must include at least one axis");
  }

  if (!themeAxes.available.includes(themeAxes.default)) {
    throw new Error(
      `Identity themeAxes.default "${themeAxes.default}" must appear in themeAxes.available`,
    );
  }
}

/**
 * Declare a brand identity that relates existing design selectors to roles,
 * palette data, theme axes, and export profiles. Returns a frozen
 * {@link IdentityDefinition} (schema version 1).
 */
export function defineIdentity(input: DefineIdentityInput): IdentityDefinition {
  assertThemeAxes(input.themeAxes);

  for (const key of SELECTOR_MAP_KEYS) {
    validateSelectorMap(key, input[key]);
  }

  const definition = IdentityDefinitionSchema.parse({
    schemaVersion: 1,
    id: input.id,
    title: input.title,
    marks: { ...(input.marks ?? {}) },
    wordmarks: { ...(input.wordmarks ?? {}) },
    lockups: { ...(input.lockups ?? {}) },
    themes: {
      default: input.themeAxes.default,
      available: [...input.themeAxes.available],
    },
    contexts: {
      ...input.paletteRoles,
      ...(input.contexts ?? {}),
    },
    exportProfiles: { ...(input.exportProfiles ?? {}) },
  });

  Object.freeze(definition.marks);
  Object.freeze(definition.wordmarks);
  Object.freeze(definition.lockups);
  Object.freeze(definition.themes.available);
  Object.freeze(definition.themes);
  Object.freeze(definition.contexts);
  Object.freeze(definition.exportProfiles);
  Object.freeze(definition);
  return definition;
}