import { defineDesign, defineVariant } from "motif";

/** Agent-authored reconstruction of the generated organic mark. */
export default defineDesign({
  id: "organic-concept",
  title: "Organic concept",
  description: "One filled Bézier ribbon. Primitive stand-ins are rejected.",
  tags: ["reconstruction", "organic"],
  adapter: "svg-string",
  canvas: { width: 256, height: 256, background: "transparent" },
  args: {
    ink: { type: "color", default: "#141414" },
  },
  render(ctx) {
    const ink = String(ctx.args.ink);
    return `<path fill="${ink}" d="M148 28 C196 72 164 104 136 132 C108 164 172 184 124 232 C96 196 60 172 92 140 C120 108 76 76 116 36 Z"/>`;
  },
  variants: {
    default: defineVariant({}),
  },
});
