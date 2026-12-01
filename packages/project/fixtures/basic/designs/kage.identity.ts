import { defineIdentity } from "@motif/identity";

export default defineIdentity({
  id: "kage",
  title: "Kage",
  marks: {
    primary: "hello/Primary",
    compact: "hello/muted",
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
  contexts: {
    app: "product",
  },
  exportProfiles: {
    web: "profiles/web.json",
  },
});