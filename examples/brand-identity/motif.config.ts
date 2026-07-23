import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  boards: ["designs/boards/**/*.board.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4178,
    open: false,
    defaultBackgrounds: ["transparent", "#ffffff", "#0B0F14", "#F3F0E8"],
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
      source: "tilde-home-signal/mint",
    },
  },
});
