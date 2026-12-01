import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  boards: ["designs/boards/**/*.board.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4182,
    open: false,
    defaultBackgrounds: ["transparent", "#17283a", "#f5f1e8"],
  },
  cache: {
    directory: ".motif/cache",
  },
});