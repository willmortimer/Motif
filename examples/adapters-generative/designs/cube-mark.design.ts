import { defaultCubeScene, type ThreeSvgSceneFn } from "@motif/adapter-three";
import { defineDesign, defineVariant } from "motif";

interface CubeMarkArgs {
  hue: number;
}

export default defineDesign<CubeMarkArgs>({
  id: "cube-mark",
  title: "Cube Mark",
  description: "Three.js SVGRenderer cube mark for deterministic vector output.",
  tags: ["three", "svg", "fixture"],
  adapter: "three-svg",
  canvas: {
    width: 256,
    height: 256,
    background: "#111111",
  },
  args: {
    hue: { type: "number", default: 210, min: 0, max: 360, step: 1 },
  },
  render(ctx) {
    const hue = Number(ctx.args.hue);
    const paint: ThreeSvgSceneFn = ({ scene }) => {
      defaultCubeScene({ scene, hue });
    };
    return paint;
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Cobalt cube",
  status: "featured",
  args: { hue: 210 },
});

export const Amber = defineVariant({
  id: "amber",
  title: "Amber cube",
  status: "candidate",
  args: { hue: 38 },
});
