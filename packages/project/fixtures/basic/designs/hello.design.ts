import {
  defineDesign,
  defineVariant,
  variantMatrix,
} from "@motif/core";

export default defineDesign({
  id: "hello",
  title: "Hello",
  adapter: "svg-string",
  canvas: { width: 100, height: 100 },
  args: {
    color: { type: "color", default: "#000000" },
  },
  render(ctx) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect fill="${ctx.args.color}" width="100" height="100"/></svg>`;
  },
});

export const Primary = defineVariant({
  title: "Primary",
  tags: ["hero", "brand"],
  status: "featured",
  args: { color: "#ff0000" },
});

export const Muted = defineVariant({
  id: "muted",
  tags: ["brand"],
  status: "candidate",
  args: { color: "#888888" },
});

export const ColorStudy = variantMatrix({
  id: "ColorStudy",
  group: "Color study",
  tags: ["study"],
  status: "exploratory",
  args: {
    color: ["#111111", "#222222"],
  },
});
