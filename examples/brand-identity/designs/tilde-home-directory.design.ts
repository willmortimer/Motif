import { defineDesign, defineVariant } from "motif";

import { drawDirectoryMark, markDocument } from "./geometry.ts";

interface DirectoryArgs {
  background: string;
  surface: string;
  foreground: string;
  accent: string;
  secondary: string;
  danger: string;
  portal: string;
  outgoing: string;
  showPortal: boolean;
  monochrome: boolean;
}

/**
 * Tilde Home Directory — Unix-home doorway mark with portal variants.
 * Geometry ported from Tilde BrandLab; kept in this example only.
 */
export default defineDesign<DirectoryArgs>({
  id: "tilde-home-directory",
  title: "Home Directory",
  description:
    "The Unix home shorthand becomes a warm, native doorway into a private workspace.",
  tags: ["tilde", "brand", "mark", "directory"],
  adapter: "svg-string",
  canvas: {
    width: 1024,
    height: 1024,
    background: "transparent",
  },
  args: {
    background: { type: "color", default: "#F3F0E8" },
    surface: { type: "color", default: "#FFFFFF" },
    foreground: { type: "color", default: "#171916" },
    accent: { type: "color", default: "#315EF5" },
    secondary: { type: "color", default: "#B9ED72" },
    danger: { type: "color", default: "#C85E47" },
    portal: { type: "color", default: "#315EF5" },
    outgoing: { type: "color", default: "#315EF5" },
    showPortal: { type: "boolean", default: true },
    monochrome: { type: "boolean", default: false },
  },
  render(ctx) {
    const body = drawDirectoryMark({
      foreground: ctx.args.foreground,
      background: ctx.args.background,
      outgoing: ctx.args.outgoing,
      portal: ctx.args.showPortal ? ctx.args.portal : null,
      showPortal: ctx.args.showPortal,
      monochrome: ctx.args.monochrome,
    });
    return markDocument(
      "Home Directory mark",
      "The Unix home shorthand becomes a warm, native doorway into a private workspace.",
      body,
    );
  },
});

export const CobaltPortal = defineVariant({
  id: "cobalt-portal",
  title: "Cobalt portal",
  status: "featured",
  args: {
    portal: "#315EF5",
    outgoing: "#315EF5",
    showPortal: true,
  },
});

export const PromptEmerges = defineVariant({
  id: "prompt-emerges",
  title: "Prompt emerges",
  status: "candidate",
  args: {
    portal: "#315EF5",
    outgoing: "#B9ED72",
    showPortal: true,
  },
});

export const CutThreshold = defineVariant({
  id: "cut-threshold",
  title: "Cut threshold",
  status: "exploratory",
  args: {
    outgoing: "#315EF5",
    showPortal: false,
  },
});
