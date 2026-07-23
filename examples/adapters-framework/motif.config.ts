import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "motif";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  designs: ["designs/**/*.design.ts", "designs/**/*.design.tsx"],
  boards: ["designs/boards/**/*.board.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4182,
    open: false,
    defaultBackgrounds: ["transparent", "#ffffff", "#0B0F14"],
  },
  // Explicit host Vite bridge: aliases only (Motif never loads host vite.config by default).
  hostIntegration: {
    mode: "explicit",
    aliases: {
      "@fw": path.join(root, "src"),
    },
  },
});
