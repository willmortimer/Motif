import { describe, expect, it } from "vitest";

import { defineIdentity } from "./define.ts";

describe("defineIdentity", () => {
  it("returns a frozen IdentityDefinition", () => {
    const identity = defineIdentity({
      id: "kage",
      title: "Kage",
      marks: {
        primary: "kage-mark/signal",
      },
      paletteRoles: {
        foreground: "#f5f1e8",
        background: "#17283a",
        accent: "#48dc87",
      },
      themeAxes: {
        default: "default",
        available: ["default", "mono"],
      },
      exportProfiles: {
        web: "profiles/web.json",
      },
    });

    expect(Object.isFrozen(identity)).toBe(true);
    expect(identity.schemaVersion).toBe(1);
    expect(identity.marks.primary).toBe("kage-mark/signal");
    expect(identity.themes.default).toBe("default");
    expect(identity.contexts.foreground).toBe("#f5f1e8");
  });

  it("rejects empty mark selectors", () => {
    expect(() =>
      defineIdentity({
        id: "kage",
        title: "Kage",
        marks: { primary: "   " },
        paletteRoles: { foreground: "#fff" },
        themeAxes: { default: "default", available: ["default"] },
      }),
    ).toThrow(/non-empty design selector/i);
  });

  it("rejects invalid selectors", () => {
    expect(() =>
      defineIdentity({
        id: "kage",
        title: "Kage",
        marks: { primary: "tag:" },
        paletteRoles: { foreground: "#fff" },
        themeAxes: { default: "default", available: ["default"] },
      }),
    ).toThrow(/invalid selector/i);
  });

  it("rejects unknown mark roles", () => {
    expect(() =>
      defineIdentity({
        id: "kage",
        title: "Kage",
        // @ts-expect-error unknown mark roles are rejected before schema parse
        marks: { responsive: "kage-mark/mono" },
        paletteRoles: { foreground: "#fff" },
        themeAxes: { default: "default", available: ["default"] },
      }),
    ).toThrow(/unknown mark role/i);
  });
});
