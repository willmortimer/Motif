import { defineDesign, defineVariant } from "motif";

/** Agent-authored reconstruction of the generated seal concept. */
export default defineDesign({
  id: "seal-concept",
  title: "Seal concept",
  description: "Double ring, hexagon, and a triangular notch. Stamp grain is not part of the mark.",
  tags: ["reconstruction", "seal"],
  adapter: "svg-string",
  canvas: { width: 256, height: 256, background: "transparent" },
  args: {
    ink: { type: "color", default: "#141414" },
  },
  render(ctx) {
    const ink = String(ctx.args.ink);
    return `<g fill="none" stroke="${ink}" stroke-linejoin="round">
      <circle cx="128" cy="140" r="96" stroke-width="7"/>
      <circle cx="128" cy="140" r="78" stroke-width="5"/>
      <polygon points="128,86 176,114 176,166 128,194 80,166 80,114" stroke-width="5"/>
      <polygon points="128,28 146,58 110,58" fill="${ink}" stroke="none"/>
    </g>`;
  },
  variants: {
    default: defineVariant({}),
  },
});
