import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4180,
    open: false,
    defaultBackgrounds: ["transparent", "#111111", "#ffffff"],
  },
  cache: {
    directory: ".motif/cache",
  },
});
