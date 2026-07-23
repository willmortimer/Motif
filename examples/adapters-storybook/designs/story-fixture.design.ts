import { defineVariant } from "motif";
import { defineStorybookCsfDesign } from "@motif/adapter-storybook";

interface MarkArgs {
  fill: string;
  label: string;
}

/**
 * CSF-simple Motif design: meta-like default + named story variants.
 * Story render returns SVG so `motif render` works without a browser.
 */
export default defineStorybookCsfDesign<MarkArgs>({
  id: "story-fixture",
  title: "Story Fixture",
  description: "CSF-shaped mark story for the Motif Storybook bridge (v0).",
  tags: ["storybook", "csf", "fixture"],
  canvas: {
    width: 128,
    height: 128,
    background: "transparent",
  },
  args: {
    fill: { type: "color", default: "#3366ff" },
    label: { type: "string", default: "Primary" },
  },
  render(args) {
    const fill = args.fill;
    const label = args.label.replaceAll(/[<>&"]/g, "");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" role="img" aria-label="${label}">
  <rect width="128" height="128" rx="16" fill="${fill}"/>
  <circle cx="64" cy="64" r="28" fill="#ffffff" fill-opacity="0.92"/>
</svg>`;
  },
});

/** CSF-like named story → Motif variant. */
export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: {
    fill: "#3366ff",
    label: "Primary",
  },
});

export const Accent = defineVariant({
  id: "Accent",
  title: "Accent",
  status: "candidate",
  args: {
    fill: "#e85d4c",
    label: "Accent",
  },
});
