import type { IdentityDefinition } from "@motif/contracts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }

  return Object.values(value).every((entry) => typeof entry === "string");
}

export function isIdentityDefinition(value: unknown): value is IdentityDefinition {
  if (!isRecord(value)) {
    return false;
  }

  return (
    value.schemaVersion === 1 &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    isStringRecord(value.marks) &&
    isStringRecord(value.wordmarks) &&
    isStringRecord(value.lockups) &&
    isRecord(value.themes) &&
    typeof value.themes.default === "string" &&
    Array.isArray(value.themes.available) &&
    value.themes.available.every((entry) => typeof entry === "string") &&
    isStringRecord(value.contexts) &&
    isStringRecord(value.exportProfiles)
  );
}