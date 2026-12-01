import type { IdentityDefinition } from "@motif/contracts";

import { brandCustomProperty } from "./names.ts";

const COLOR_LIKE =
  /^(#[\da-fA-F]{3,8}|rgba?\(|hsla?\(|transparent|currentcolor)$/i;

/** Extract palette role colors from an identity contexts map. */
export function paletteRolesFromIdentity(
  identity: IdentityDefinition,
): Record<string, string> {
  const roles: Record<string, string> = {};

  for (const [role, value] of Object.entries(identity.contexts)) {
    const trimmed = value.trim();
    if (COLOR_LIKE.test(trimmed)) {
      roles[role] = trimmed;
    }
  }

  return roles;
}

export interface ThemeSheetOptions {
  readonly selector?: string;
}

/** Build a CSS theme sheet using only `--brand-*` custom properties. */
export function buildThemeSheet(
  paletteRoles: Readonly<Record<string, string>>,
  options?: ThemeSheetOptions,
): string {
  const selector = options?.selector ?? ":root";
  const lines: string[] = [];

  for (const [role, value] of Object.entries(paletteRoles)) {
    const property = brandCustomProperty(role);
    lines.push(`  ${property}: ${value};`);
  }

  return `${selector} {\n${lines.join("\n")}\n}\n`;
}