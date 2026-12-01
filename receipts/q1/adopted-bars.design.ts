import { defineDesign, defineVariant } from "motif";

/**
 * Adopted reconstruction mark.
 * Fitted summary: {"kind": "composition","parameters": {"holeCount": 0,"islandCount": 0,"primitives": [{"componentId": "c1","kind": "polygon","role": "outer","vertexCount": 4},{"componentId": "c2","kind": "polygon","role": "outer","vertexCount": 4}]}}
 * Written by Motif study.adopt — edit freely; study.promote does not rewrite this file.
 */
export default defineDesign({
  id: "adopted-bars",
  title: "Adopted mark",
  description: "Reconstructed from a reference raster via Motif reconstruction study.",
  tags: ["reconstruction", "adopted", "composition"],
  adapter: "svg-string",
  canvas: {
    width: 128,
    height: 128,
    background: "transparent",
  },
  args: {
    fill: { type: "color", default: "#111111" },
  },
  render(ctx) {
    const fill = String(ctx.args.fill);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="Study candidate"><path d="M 36 80 L 36 99 L 91 99 L 91 80 Z" fill="${fill}" fill-rule="nonzero"/><path d="M 20 28 L 20 47 L 107 47 L 107 28 Z" fill="${fill}" fill-rule="nonzero"/></svg>`;
  },
});

export const Default = defineVariant({
  id: "default",
  title: "Default",
  status: "candidate",
  args: {},
});
