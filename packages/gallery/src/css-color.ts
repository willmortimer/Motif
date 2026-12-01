/** True when `value` is safe to use as a CSS color in a swatch. */
export function looksLikeCssColor(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return true;
  }

  if (/^(rgb|rgba|hsl|hsla|hwb|lab|lch|oklch|oklab)\(/i.test(trimmed)) {
    return true;
  }

  if (/^color\(/i.test(trimmed)) {
    return true;
  }

  return false;
}