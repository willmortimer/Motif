import {
  defineDesign,
  defineVariant,
  variantMatrix,
} from "motif";

import { NORTH_PALETTE } from "./palettes.ts";

export interface NorthMarkArgs {
  ink: string;
  paper: string;
  accent: string;
  secondary: string;
  stroke: number;
}

function markSvg(args: NorthMarkArgs): string {
  const { ink, paper, accent, secondary, stroke } = args;
  const sw = Math.max(8, Number(stroke));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="Northmark">
  <rect width="256" height="256" rx="48" fill="${paper}"/>
  <path d="M48 188 L128 52 L208 188 Z" fill="none" stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round"/>
  <path d="M88 188 L128 112 L168 188 Z" fill="${accent}" opacity="0.92"/>
  <circle cx="128" cy="168" r="14" fill="${secondary}"/>
</svg>`;
}

/**
 * Primary identity mark — args, statuses, tags, matrix, export recipes.
 */
export default defineDesign<NorthMarkArgs>({
  id: "north-mark",
  title: "Northmark",
  description: "Showcase identity mark: curated variants + color study matrix.",
  tags: ["brand", "mark", "showcase"],
  adapter: "svg-string",
  canvas: {
    width: 256,
    height: 256,
    background: "transparent",
  },
  args: {
    ink: { type: "color", default: NORTH_PALETTE.ink },
    paper: { type: "color", default: NORTH_PALETTE.paper },
    accent: { type: "color", default: NORTH_PALETTE.aurora },
    secondary: { type: "color", default: NORTH_PALETTE.violet },
    stroke: { type: "number", default: 14, min: 8, max: 28, step: 1 },
  },
  policies: ["logo"],
  render(ctx) {
    return markSvg(ctx.args);
  },
});

export const Aurora = defineVariant({
  id: "aurora",
  title: "Aurora",
  status: "featured",
  tags: ["hero", "brand"],
  args: {
    accent: NORTH_PALETTE.aurora,
    secondary: NORTH_PALETTE.violet,
  },
});

export const Ember = defineVariant({
  id: "ember",
  title: "Ember",
  status: "candidate",
  tags: ["brand"],
  args: {
    accent: NORTH_PALETTE.ember,
    secondary: NORTH_PALETTE.moss,
  },
});

export const Ink = defineVariant({
  id: "ink",
  title: "Ink",
  status: "exploratory",
  tags: ["mono"],
  args: {
    paper: "#ffffff",
    accent: NORTH_PALETTE.ink,
    secondary: "#64748b",
    stroke: 16,
  },
});

/** Cartesian study — discover with `motif matrix north-mark` or list. */
export const AccentStudy = variantMatrix({
  id: "AccentStudy",
  title: "Accent study",
  group: "Accent study",
  tags: ["study", "showcase"],
  status: "exploratory",
  args: {
    accent: [NORTH_PALETTE.aurora, NORTH_PALETTE.ember, NORTH_PALETTE.moss],
  },
});
