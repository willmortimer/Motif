import path from "node:path";
import { fileURLToPath } from "node:url";

import { defineConfig } from "motif";

const root = path.dirname(fileURLToPath(import.meta.url));

/**
 * Kitchen-sink Motif project: one fictional brand exercising the main loop.
 */
export default defineConfig({
  designs: ["designs/**/*.design.ts", "designs/**/*.svg"],
  boards: ["designs/boards/**/*.board.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4184,
    open: false,
    defaultBackgrounds: ["transparent", "#ffffff", "#0f172a", "#f8fafc"],
  },
  cache: {
    directory: ".motif/cache",
  },
  policies: {
    logo: {
      requireVector: true,
      prohibitExternalReferences: true,
      prohibitEmbeddedRaster: true,
      prohibitAnimation: true,
    },
  },
  exports: {
    mark: {
      recipe: "mark",
      source: "north-mark/aurora",
    },
    favicon: {
      recipe: "favicon",
      source: "north-mark/aurora",
    },
    "app-icon": {
      recipe: "app-icon",
      source: "north-mark/aurora",
    },
  },
  // Explicit host bridge surface (Motif never auto-loads host Vite config).
  hostIntegration: {
    mode: "explicit",
    aliases: {
      "@north": path.join(root, "designs"),
    },
  },
});
