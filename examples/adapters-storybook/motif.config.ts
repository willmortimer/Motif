import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4181,
    open: false,
    defaultBackgrounds: ["transparent", "#ffffff", "#0B0F14"],
  },
});
