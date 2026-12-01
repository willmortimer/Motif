import { describe, expect, it } from "vitest";

import { brandCustomProperty, isBrandCustomProperty } from "./names.ts";
import { buildThemeSheet } from "./sheet.ts";

const GALLERY_CHROME_TOKENS = [
  "--color-ink",
  "--color-paper",
  "--color-accent",
  "--font-display",
  "--shadow-chrome",
] as const;

describe("brandCustomProperty", () => {
  it("namespaces palette roles under --brand-", () => {
    expect(brandCustomProperty("foreground")).toBe("--brand-foreground");
    expect(brandCustomProperty("accentSoft")).toBe("--brand-accent-soft");
  });

  it("never emits gallery chrome token names", () => {
    const sheet = buildThemeSheet({
      foreground: "#f5f1e8",
      background: "#17283a",
      accent: "#48dc87",
    });

    for (const chrome of GALLERY_CHROME_TOKENS) {
      expect(sheet).not.toContain(chrome);
    }

    expect(sheet).toContain("--brand-foreground");
    expect(sheet).toContain("--brand-background");
    expect(sheet).toContain("--brand-accent");
  });

  it("marks only brand properties as brand-safe", () => {
    expect(isBrandCustomProperty("--brand-foreground")).toBe(true);
    expect(isBrandCustomProperty("--color-ink")).toBe(false);
    expect(isBrandCustomProperty("--brand-color-ink")).toBe(false);
  });
});