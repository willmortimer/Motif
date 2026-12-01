import { defineDesign, defineVariant } from "@motif/core";

import { HELPER_INK } from "./helper.ts";

export default defineDesign({
  id: "mark",
  title: "Mark",
  adapter: "svg-string",
  canvas: { width: 64, height: 64, pixelRatio: 1 },
  args: {
    ink: { type: "color", default: HELPER_INK },
  },
  render(ctx) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect fill="${ctx.args.ink}" width="64" height="64"/></svg>`;
  },
});

export const Default = defineVariant({
  id: "default",
  args: { ink: HELPER_INK },
});
