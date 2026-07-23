import { defineVariant } from "motif";
import { defineSvelteDesign } from "@motif/adapter-svelte";

export default defineSvelteDesign<{ fill: string }>({
  id: "svelte-mark",
  title: "Svelte Mark",
  description: "Svelte Motif design (SVG string; sync Motif render).",
  tags: ["framework", "svelte"],
  canvas: { width: 64, height: 64, background: "transparent" },
  args: {
    fill: { type: "color", default: "#ff3e00" },
  },
  component: (args) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img">
  <path d="M16 40c8 12 24 12 32 0C40 28 24 28 16 40Z" fill="${args.fill}"/>
  <path d="M16 24c8 12 24 12 32 0C40 12 24 12 16 24Z" fill="${args.fill}" fill-opacity="0.55"/>
</svg>`,
});

export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: { fill: "#ff3e00" },
});
