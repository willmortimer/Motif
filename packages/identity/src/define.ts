import { IdentityDefinitionSchema, type IdentityDefinition } from "@motif/contracts";
import { parseSelector } from "@motif/core";

import type { DefineIdentityInput } from "./types.ts";
import { isMarkRole, isWordmarkRole, MARK_ROLES, WORDMARK_ROLES } from "./roles.ts";

const SELECTOR_MAP_KEYS = ["marks", "wordmarks", "lockups"] as const;

function validateMarkRoles(identityId: string, marks: DefineIdentityInput["marks"]): void {
  if (marks === undefined) {
    return;
  }

  for (const role of Object.keys(marks)) {
    if (!isMarkRole(role)) {
      throw new Error(
        `Identity ${identityId}: unknown mark role "${role}" (expected one of: ${MARK_ROLES.join(", ")})`,
      );
    }
  }
}

function validateWordmarkRoles(
  identityId: string,
  wordmarks: DefineIdentityInput["wordmarks"],
): void {
  if (wordmarks === undefined) {
    return;
  }

  for (const role of Object.keys(wordmarks)) {
    if (!isWordmarkRole(role)) {
      throw new Error(
        `Identity ${identityId}: unknown wordmark role "${role}" (expected one of: ${WORDMARK_ROLES.join(", ")})`,
      );
    }
  }
}

function validateSelectorMap(
  identityId: string,
  map: Readonly<Record<string, string>> | undefined,
): void {
  if (map === undefined) {
    return;
  }

  for (const [role, selector] of Object.entries(map)) {
    if (selector.trim().length === 0) {
      throw new Error(
        `Identity ${identityId}: role "${role}" requires a non-empty design selector`,
      );
    }

    try {
      parseSelector(selector);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Identity ${identityId}: invalid selector for role "${role}" (${message})`,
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
  validateMarkRoles(input.id, input.marks);
  validateWordmarkRoles(input.id, input.wordmarks);

  for (const key of SELECTOR_MAP_KEYS) {
    validateSelectorMap(input.id, input[key]);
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