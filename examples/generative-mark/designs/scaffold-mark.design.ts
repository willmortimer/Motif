import {
  defineDesign,
  defineVariant,
  variantMatrix,
} from "motif";

import {
  buildScaffold,
  clampDivisions,
  renderScaffoldSvg,
  type ScaffoldParams,
} from "./scaffold-system.ts";

export interface ScaffoldMarkArgs {
  divisions: number;
  tilt: number;
  depthFade: number;
  nodeSize: number;
  glowNodes: number;
  pulseCount: number;
  pulseSpeed: number;
  signal: string;
  highlight: string;
  ground: string;
  /** When true, bake glow/pulse at `RenderContext.time`. */
  motion: boolean;
}

function toParams(args: ScaffoldMarkArgs, time: number): ScaffoldParams {
  return {
    divisions: clampDivisions(Number(args.divisions)),
    tiltDeg: Number(args.tilt),
    depthFade: Number(args.depthFade),
    nodeSize: Number(args.nodeSize),
    glowNodes: Number(args.glowNodes),
    pulseCount: Number(args.pulseCount),
    pulseSpeed: Number(args.pulseSpeed),
    signal: String(args.signal),
    highlight: String(args.highlight),
    ground: String(args.ground),
    time,
    motion: Boolean(args.motion),
  };
}

/**
 * Brand / export path: generative-lab knobs as Motif args → deterministic SVG.
 */
export default defineDesign<ScaffoldMarkArgs>({
  id: "scaffold-mark",
  title: "Scaffold mark",
  description:
    "Generative axonometric scaffold — Motif args/variants stand in for a live explorer UI.",
  tags: ["generative", "scaffold", "brand"],
  adapter: "svg-string",
  canvas: {
    width: 512,
    height: 512,
    background: "transparent",
  },
  args: {
    divisions: { type: "number", default: 2, min: 1, max: 6, step: 1 },
    tilt: { type: "number", default: 30, min: 15, max: 45, step: 1 },
    depthFade: { type: "number", default: 0.75, min: 0, max: 1, step: 0.05 },
    nodeSize: { type: "number", default: 1, min: 0.5, max: 2, step: 0.05 },
    glowNodes: { type: "number", default: 0, min: 0, max: 12, step: 1 },
    pulseCount: { type: "number", default: 0, min: 0, max: 8, step: 1 },
    pulseSpeed: { type: "number", default: 0.8, min: 0.1, max: 2, step: 0.1 },
    signal: { type: "color", default: "#3b82f6" },
    highlight: { type: "color", default: "#93c5fd" },
    ground: { type: "color", default: "#0f172a" },
    motion: { type: "boolean", default: false },
  },
  render(ctx) {
    const params = toParams(ctx.args, ctx.time);
    const system = buildScaffold(ctx.canvas.width, params, () => ctx.random());
    return renderScaffoldSvg(system, params);
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Primary",
  status: "featured",
  seed: 12345,
  args: {
    divisions: 2,
    tilt: 30,
    depthFade: 0.75,
    nodeSize: 1,
    motion: false,
    glowNodes: 0,
    pulseCount: 0,
  },
});

export const UnitCell = defineVariant({
  id: "unit-cell",
  title: "Unit cell",
  status: "candidate",
  seed: 12345,
  args: {
    divisions: 1,
    tilt: 30,
    depthFade: 0.55,
    nodeSize: 1.1,
    motion: false,
  },
});

/** Frozen still with glow + pulses (living canvas → one frame). */
export const Awake = defineVariant({
  id: "awake",
  title: "Awake frame",
  status: "exploratory",
  seed: 12345,
  time: 1.25,
  args: {
    divisions: 2,
    tilt: 30,
    depthFade: 0.75,
    nodeSize: 1,
    glowNodes: 4,
    pulseCount: 3,
    pulseSpeed: 0.8,
    motion: true,
  },
});

export const Warm = defineVariant({
  id: "warm",
  title: "Warm ground",
  status: "candidate",
  seed: 42,
  args: {
    divisions: 2,
    signal: "#ea580c",
    highlight: "#fdba74",
    ground: "#1c1410",
    motion: false,
  },
});

export const SeedStudy = variantMatrix({
  id: "SeedStudy",
  title: "Seed study",
  status: "exploratory",
  tags: ["generative", "matrix"],
  args: {
    divisions: [1, 2, 3],
  },
});
