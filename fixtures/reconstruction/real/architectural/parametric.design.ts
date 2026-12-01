import { defineDesign, defineVariant } from "motif";

/** Agent-authored reconstruction of the generated architectural mark. */
export default defineDesign({
  id: "architectural-concept",
  title: "Architectural concept",
  description: "Peaked lintel over three piers. Splatter is rejected as noise.",
  tags: ["reconstruction", "architectural"],
  adapter: "svg-string",
  canvas: { width: 256, height: 256, background: "transparent" },
  args: {
    ink: { type: "color", default: "#141414" },
  },
  render(ctx) {
    const ink = String(ctx.args.ink);
    return `<g fill="${ink}">
      <path d="M24 124 L128 40 L232 124 L214 124 L128 58 L42 124 Z"/>
      <rect x="48" y="124" width="26" height="100"/>
      <rect x="115" y="112" width="26" height="112"/>
      <rect x="182" y="124" width="26" height="92"/>
    </g>`;
  },
  variants: {
    default: defineVariant({}),
  },
});
