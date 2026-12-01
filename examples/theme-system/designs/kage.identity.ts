import { defineIdentity } from "@motif/identity";

export default defineIdentity({
  id: "kage",
  title: "Kage",
  marks: {
    primary: "kage-mark/signal",
    responsive: "kage-mark/mono",
  },
  paletteRoles: {
    foreground: "#f5f1e8",
    background: "#17283a",
    accent: "#48dc87",
    shadow: "#0d1218",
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