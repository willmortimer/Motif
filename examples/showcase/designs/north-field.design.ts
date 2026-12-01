import { defineDesign, defineVariant } from "motif";

import { NORTH_PALETTE } from "./palettes.ts";

export interface NorthFieldArgs {
  count: number;
  accent: string;
  ground: string;
}

/**
 * Seeded generative companion — same Motif loop, `seed` drives layout.
 */
export default defineDesign<NorthFieldArgs>({
  id: "north-field",
  title: "North field",
  description: "Deterministic particle field from Motif seed + args.",
  tags: ["generative", "showcase", "seed"],
  adapter: "svg-string",
  canvas: {
    width: 256,
    height: 256,
    background: "transparent",
  },
  args: {
    count: { type: "number", default: 18, min: 6, max: 48, step: 1 },
    accent: { type: "color", default: NORTH_PALETTE.aurora },
    ground: { type: "color", default: NORTH_PALETTE.ink },
  },
  render(ctx) {
    const count = Math.max(1, Math.round(Number(ctx.args.count)));
    const accent = String(ctx.args.accent);
    const ground = String(ctx.args.ground);
    const dots: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + ctx.random() * 0.35;
      const radius = 48 + ctx.random() * 56;
      const x = 128 + Math.cos(angle) * radius;
      const y = 128 + Math.sin(angle) * radius;
      const r = 4 + ctx.random() * 7;
      const opacity = (0.45 + ctx.random() * 0.5).toFixed(2);
      dots.push(
        `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" fill="${accent}" fill-opacity="${opacity}"/>`,
      );
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="North field">
  <rect width="256" height="256" rx="32" fill="${ground}"/>
  <circle cx="128" cy="128" r="22" fill="${accent}"/>
  ${dots.join("\n  ")}
</svg>`;
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Primary seed",
  status: "featured",
  seed: 42,
  tags: ["hero"],
  args: { count: 18 },
});

export const Dense = defineVariant({
  id: "dense",
  title: "Dense seed",
  status: "candidate",
  seed: 99,
  args: { count: 32, accent: NORTH_PALETTE.moss },
});

export const Night = defineVariant({
  id: "night",
  title: "Night seed",
  status: "exploratory",
  seed: 7,
  args: {
    count: 22,
    accent: NORTH_PALETTE.violet,
    ground: "#020617",
  },
});
