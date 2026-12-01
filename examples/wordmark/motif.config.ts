import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4183,
    open: false,
    defaultBackgrounds: ["transparent", "#17283a", "#f5f1e8"],
  },
  cache: {
    directory: ".motif/cache",
  },
});
