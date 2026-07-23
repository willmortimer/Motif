import { defineVariant } from "motif";
import { defineSolidDesign } from "@motif/adapter-solid";

export default defineSolidDesign<{ fill: string }>({
  id: "solid-mark",
  title: "Solid Mark",
  description: "Solid Motif design (SVG string; sync Motif render).",
  tags: ["framework", "solid"],
  canvas: { width: 64, height: 64, background: "transparent" },
  args: {
    fill: { type: "color", default: "#2c4f7c" },
  },
  component: (args) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img">
  <rect x="10" y="10" width="44" height="44" rx="8" fill="${args.fill}"/>
</svg>`,
});

export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: { fill: "#2c4f7c" },
});
