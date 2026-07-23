import { defineConfig } from "@motif/core";

export default defineConfig({
  designs: ["designs/**/*.design.ts", "designs/**/*.svg"],
  boards: ["designs/boards/**/*.board.ts"],
});
