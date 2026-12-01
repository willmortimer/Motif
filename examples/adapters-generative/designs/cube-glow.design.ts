import {
  defaultCubeWebglScene,
  isWebglAvailable,
  type ThreeWebglSceneFn,
} from "@motif/adapter-three";
import { defineDesign, defineVariant } from "motif";

interface CubeGlowArgs {
  hue: number;
}

export default defineDesign<CubeGlowArgs>({
  id: "cube-glow",
  title: "Cube Glow",
  description: "Three.js WebGL cube raster fixture (skipped when GL is unavailable).",
  tags: ["three", "webgl", "fixture"],
  adapter: "three-webgl",
  canvas: {
    width: 128,
    height: 128,
    background: "#111111",
  },
  args: {
    hue: { type: "number", default: 42, min: 0, max: 360, step: 1 },
  },
  render(ctx) {
    const hue = Number(ctx.args.hue);
    const paint: ThreeWebglSceneFn = ({ scene }) => {
      defaultCubeWebglScene({ scene, hue });
    };
    return paint;
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Lime glow",
  status: "featured",
  args: { hue: 42 },
});

export { isWebglAvailable };
