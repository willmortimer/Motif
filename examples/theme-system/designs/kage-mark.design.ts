import { defineDesign, defineVariant } from "motif";

interface KageArgs {
  foreground: string;
  shadow: string;
  accent: string;
}

/** Original Kage mark — a soft silhouette with an offset shadow plane. */
export default defineDesign<KageArgs>({
  id: "kage-mark",
  title: "Kage Mark",
  description: "Shadow silhouette mark for the theme-system example.",
  tags: ["kage", "brand", "mark"],
  adapter: "svg-string",
  canvas: {
    width: 512,
    height: 512,
    background: "transparent",
  },
  args: {
    foreground: { type: "color", default: "#f5f1e8" },
    shadow: { type: "color", default: "#17283a" },
    accent: { type: "color", default: "#48dc87" },
  },
  render(ctx) {
    const { foreground, shadow, accent } = ctx.args;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <title>Kage mark</title>
  <ellipse cx="280" cy="300" rx="148" ry="108" fill="${shadow}" opacity="0.45"/>
  <path
    d="M256 96 C148 96 88 196 88 272 C88 360 168 416 256 416 C344 416 424 360 424 272 C424 196 364 96 256 96 Z"
    fill="${shadow}"
  />
  <path
    d="M256 128 C172 128 120 212 120 272 C120 336 184 384 256 384 C328 384 392 336 392 272 C392 212 340 128 256 128 Z"
    fill="${foreground}"
  />
  <circle cx="332" cy="196" r="28" fill="${accent}"/>
</svg>`;
  },
});

export const Signal = defineVariant({
  id: "signal",
  title: "Kage signal",
  status: "featured",
  tags: ["brand", "hero"],
});

export const Mono = defineVariant({
  id: "mono",
  title: "Kage mono",
  status: "candidate",
  tags: ["brand", "mono"],
  args: {
    foreground: "#f5f1e8",
    shadow: "#0d1218",
    accent: "#f5f1e8",
  },
});