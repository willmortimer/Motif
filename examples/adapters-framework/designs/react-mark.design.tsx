import { createElement } from "react";
import { defineVariant } from "motif";
import { defineReactDesign } from "@motif/adapter-react";

export default defineReactDesign<{ fill: string }>({
  id: "react-mark",
  title: "React Mark",
  description: "SSR React → SVG Motif design.",
  tags: ["framework", "react"],
  canvas: { width: 64, height: 64, background: "transparent" },
  args: {
    fill: { type: "color", default: "#2563eb" },
  },
  component: (args) =>
    createElement(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        width: 64,
        height: 64,
        viewBox: "0 0 64 64",
        role: "img",
      },
      createElement("rect", {
        width: 64,
        height: 64,
        rx: 12,
        fill: args.fill,
      }),
      createElement("circle", {
        cx: 32,
        cy: 32,
        r: 14,
        fill: "#ffffff",
        fillOpacity: 0.92,
      }),
    ),
});

export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: { fill: "#2563eb" },
});

export const Night = defineVariant({
  id: "Night",
  title: "Night",
  status: "candidate",
  args: { fill: "#0f172a" },
});
