import { defineConfig } from "motif";

export default defineConfig({
  designs: ["designs/**/*.design.ts"],
  gallery: {
    host: "127.0.0.1",
    port: 4180,
    open: false,
  },
  cache: {
    directory: ".motif/cache",
  },
});
