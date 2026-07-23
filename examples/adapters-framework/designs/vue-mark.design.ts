import { defineVariant } from "motif";
import { defineVueDesign } from "@motif/adapter-vue";

export default defineVueDesign<{ fill: string }>({
  id: "vue-mark",
  title: "Vue Mark",
  description: "Vue Motif design (SVG string from SSR-friendly factory).",
  tags: ["framework", "vue"],
  canvas: { width: 64, height: 64, background: "transparent" },
  args: {
    fill: { type: "color", default: "#42b883" },
  },
  component: (args) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img">
  <polygon points="32,8 56,52 8,52" fill="${args.fill}"/>
</svg>`,
});

export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: { fill: "#42b883" },
});
