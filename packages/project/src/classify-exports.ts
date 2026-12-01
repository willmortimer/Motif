import type {
  BoardDefinition,
  DesignDefinition,
  VariantDefinition,
  VariantMatrixDefinition,
} from "@motif/core";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isDesignDefinition(value: unknown): value is DesignDefinition {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
  value.adapter !== undefined &&
    isRecord(value.canvas) &&
    typeof value.canvas.width === "number" &&
    typeof value.canvas.height === "number" &&
    isRecord(value.args) &&
    typeof value.render === "function"
  );
}

export function isBoardDefinition(value: unknown): value is BoardDefinition {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    value.adapter !== undefined &&
    isRecord(value.canvas) &&
    typeof value.canvas.width === "number" &&
    typeof value.canvas.height === "number" &&
    typeof value.render === "function"
  );
}

export function isVariantMatrixDefinition(
  value: unknown,
): value is VariantMatrixDefinition {
  if (!isRecord(value) || typeof value.id !== "string") {
    return false;
  }

  if (!isRecord(value.args)) {
    return false;
  }

  const entries = Object.values(value.args);
  // Empty args must not count as a matrix (vacuous "all arrays" would steal plain variants).
  if (entries.length === 0) {
    return false;
  }

  for (const entry of entries) {
    if (!Array.isArray(entry)) {
      return false;
    }
  }

  return true;
}

export function isVariantDefinition(value: unknown): value is VariantDefinition {
  if (!isRecord(value)) {
    return false;
  }

  if (isDesignDefinition(value) || isBoardDefinition(value)) {
    return false;
  }

  if (isVariantMatrixDefinition(value)) {
    return false;
  }

  if ("args" in value) {
    if (!isRecord(value.args)) {
      return false;
    }

    for (const entry of Object.values(value.args)) {
      if (Array.isArray(entry)) {
        return false;
      }
    }

    return true;
  }

  return (
    "status" in value ||
    "group" in value ||
    "seed" in value ||
    "time" in value ||
    "frame" in value ||
    "title" in value ||
    "tags" in value
  );
}
