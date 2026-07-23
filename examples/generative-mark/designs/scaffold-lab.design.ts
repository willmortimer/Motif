import { defineDesign, defineVariant } from "motif";

import {
  buildScaffold,
  clampDivisions,
  drawScaffoldCanvas,
  type ScaffoldParams,
} from "./scaffold-system.ts";

export interface ScaffoldLabArgs {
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
}

/**
 * Exploratory raster path — same knobs, canvas-2d still at frozen `time`.
 */
export default defineDesign<ScaffoldLabArgs>({
  id: "scaffold-lab",
  title: "Scaffold lab",
  description:
    "Generative scaffold still via canvas-2d; freeze time for agent review.",
  tags: ["generative", "canvas", "scaffold"],
  adapter: "canvas-2d",
  canvas: {
    width: 512,
    height: 512,
    background: "#0f172a",
  },
  args: {
    divisions: { type: "number", default: 2, min: 1, max: 6, step: 1 },
    tilt: { type: "number", default: 30, min: 15, max: 45, step: 1 },
    depthFade: { type: "number", default: 0.75, min: 0, max: 1, step: 0.05 },
    nodeSize: { type: "number", default: 1, min: 0.5, max: 2, step: 0.05 },
    glowNodes: { type: "number", default: 4, min: 0, max: 12, step: 1 },
    pulseCount: { type: "number", default: 3, min: 0, max: 8, step: 1 },
    pulseSpeed: { type: "number", default: 0.8, min: 0.1, max: 2, step: 0.1 },
    signal: { type: "color", default: "#3b82f6" },
    highlight: { type: "color", default: "#93c5fd" },
    ground: { type: "color", default: "#0f172a" },
  },
  render(ctx) {
    const params: ScaffoldParams = {
      divisions: clampDivisions(Number(ctx.args.divisions)),
      tiltDeg: Number(ctx.args.tilt),
      depthFade: Number(ctx.args.depthFade),
      nodeSize: Number(ctx.args.nodeSize),
      glowNodes: Number(ctx.args.glowNodes),
      pulseCount: Number(ctx.args.pulseCount),
      pulseSpeed: Number(ctx.args.pulseSpeed),
      signal: String(ctx.args.signal),
      highlight: String(ctx.args.highlight),
      ground: String(ctx.args.ground),
      time: ctx.time,
      motion: true,
    };
    const system = buildScaffold(ctx.canvas.width, params, () => ctx.random());
    return (canvasCtx: CanvasRenderingContext2D) => {
      drawScaffoldCanvas(canvasCtx, system, params);
    };
  },
});

export const Default = defineVariant({
  id: "default",
  title: "Default lab",
  status: "featured",
  seed: 12345,
  time: 0,
  args: {},
});

export const MidPulse = defineVariant({
  id: "mid-pulse",
  title: "Mid pulse",
  status: "candidate",
  seed: 12345,
  time: 2.4,
  args: {
    glowNodes: 5,
    pulseCount: 4,
  },
});

export const Dense = defineVariant({
  id: "dense",
  title: "Dense scaffold",
  status: "exploratory",
  seed: 88,
  time: 0.8,
  args: {
    divisions: 3,
    depthFade: 0.85,
    glowNodes: 6,
    pulseCount: 5,
  },
});
