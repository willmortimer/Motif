import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4183,
    open: false,
    defaultBackgrounds: ["transparent", "#0f172a", "#ffffff"],
  },
  cache: {
    directory: ".motif/cache",
  },
});
