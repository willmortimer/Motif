import type { P5Sketch } from "@motif/adapter-p5";
import { defineDesign, defineVariant } from "motif";

interface SeededCirclesArgs {
  count: number;
  hue: number;
}

export default defineDesign<SeededCirclesArgs>({
  id: "seeded-circles",
  title: "Seeded Circles",
  description: "Deterministic p5 particle ring driven by Motif seed.",
  tags: ["p5", "generative", "fixture"],
  adapter: "p5",
  canvas: {
    width: 256,
    height: 256,
    background: "#0d1117",
  },
  args: {
    count: { type: "number", default: 24, min: 4, max: 64, step: 1 },
    hue: { type: "number", default: 200, min: 0, max: 360, step: 1 },
  },
  render(ctx) {
    const sketch: P5Sketch = (p) => {
      p.setup = () => {
        p.colorMode(p.HSB, 360, 100, 100, 100);
      };
      p.draw = () => {
        p.background(220, 20, 8, 100);
        const count = Number(ctx.args.count);
        const hue = Number(ctx.args.hue);
        for (let index = 0; index < count; index += 1) {
          const angle = (index / count) * p.TWO_PI;
          const orbit = 72 + p.random() * 16;
          const x = p.width / 2 + Math.cos(angle) * orbit;
          const y = p.height / 2 + Math.sin(angle) * orbit;
          p.noStroke();
          p.fill(hue, 70, 90, 90);
          p.circle(x, y, 8 + p.random() * 6);
        }
      };
    };
    return sketch;
  },
});

export const Primary = defineVariant({
  id: "primary",
  title: "Primary seed",
  status: "featured",
  seed: 42,
  args: { hue: 200 },
});

export const Warm = defineVariant({
  id: "warm",
  title: "Warm seed",
  status: "candidate",
  seed: 99,
  args: { hue: 28 },
});
