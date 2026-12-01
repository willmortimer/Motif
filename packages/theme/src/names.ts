const GALLERY_CHROME_PREFIXES = [
  "--color-",
  "--font-",
  "--shadow-",
] as const;

/** Map a palette role name to a brand-scoped custom property (`--brand-*`). */
export function brandCustomProperty(role: string): string {
  const trimmed = role.trim();
  if (trimmed.length === 0) {
    throw new Error("Palette role must be a non-empty string");
  }

  const kebab = trimmed
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[\s_]+/g, "-")
    .toLowerCase();

  const property = `--brand-${kebab}`;

  for (const prefix of GALLERY_CHROME_PREFIXES) {
    if (property.startsWith(prefix)) {
      throw new Error(
        `Palette role "${role}" would collide with Motif gallery chrome tokens`,
      );
    }
  }

  if (property === "--brand-color-ink" || property === "--brand-color-paper") {
    throw new Error(
      `Palette role "${role}" must not restyle Motif gallery chrome`,
    );
  }

  return property;
}

const CHROME_TAIL_PREFIXES = ["color-", "font-", "shadow-"] as const;

/** True when a CSS custom property is safe brand output (not gallery chrome). */
export function isBrandCustomProperty(property: string): boolean {
  if (!property.startsWith("--brand-")) {
    return false;
  }

  const tail = property.slice("--brand-".length);
  return !CHROME_TAIL_PREFIXES.some((prefix) => tail.startsWith(prefix));
}