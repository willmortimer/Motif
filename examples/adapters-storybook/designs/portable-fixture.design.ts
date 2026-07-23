import { defineVariant } from "motif";
import { composePortableStory } from "@motif/adapter-storybook";

interface MarkArgs {
  fill: string;
}

/**
 * Portable Stories–style composition: meta + story → Motif design.
 */
export default composePortableStory<MarkArgs>({
  id: "portable-fixture",
  title: "Portable Fixture",
  tags: ["storybook", "portable"],
  canvas: {
    width: 96,
    height: 96,
    background: "transparent",
  },
  meta: {
    title: "Mark/Portable",
    args: { fill: "#3d8b7a" },
    component: (args) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <rect width="96" height="96" rx="20" fill="${args.fill}"/>
</svg>`,
  },
  story: {
    name: "Default",
  },
});

export const Primary = defineVariant({
  id: "Primary",
  title: "Primary",
  status: "featured",
  args: { fill: "#3d8b7a" },
});

export const Night = defineVariant({
  id: "Night",
  title: "Night",
  status: "candidate",
  args: { fill: "#171b24" },
});
