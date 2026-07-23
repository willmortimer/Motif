import { defineDesign, defineVariant } from "motif";

import { drawSignalMark, markDocument } from "./geometry.ts";

interface SignalArgs {
  background: string;
  surface: string;
  foreground: string;
  accent: string;
  secondary: string;
  danger: string;
  monochrome: boolean;
}

/**
 * Tilde Home Signal — continuous route mark with colorway variants.
 * Geometry ported from Tilde BrandLab; kept in this example only.
 */
export default defineDesign<SignalArgs>({
  id: "tilde-home-signal",
  title: "Home Signal",
  description:
    "A continuous route between this Apple device and the machines that belong to you.",
  tags: ["tilde", "brand", "mark", "signal"],
  adapter: "svg-string",
  canvas: {
    width: 1024,
    height: 1024,
    background: "transparent",
  },
  args: {
    background: { type: "color", default: "#0B0F14" },
    surface: { type: "color", default: "#151B22" },
    foreground: { type: "color", default: "#F1F4F2" },
    accent: { type: "color", default: "#45DFA0" },
    secondary: { type: "color", default: "#8B7CFF" },
    danger: { type: "color", default: "#FF665C" },
    monochrome: { type: "boolean", default: false },
  },
  render(ctx) {
    const body = drawSignalMark({
      foreground: ctx.args.foreground,
      signal: ctx.args.accent,
      monochrome: ctx.args.monochrome,
    });
    return markDocument(
      "Home Signal mark",
      "A continuous route between this Apple device and the machines that belong to you.",
      body,
    );
  },
});

export const Mint = defineVariant({
  id: "mint",
  title: "Signal mint",
  status: "featured",
  args: { accent: "#45DFA0" },
});

export const Cyan = defineVariant({
  id: "cyan",
  title: "Electric cyan",
  status: "candidate",
  args: { accent: "#42C8FF" },
});

export const Cobalt = defineVariant({
  id: "cobalt",
  title: "Direct cobalt",
  status: "candidate",
  args: { accent: "#5D7CFF" },
});

export const Orchid = defineVariant({
  id: "orchid",
  title: "Relay orchid",
  status: "exploratory",
  args: { accent: "#B58CFF" },
});

export const Amber = defineVariant({
  id: "amber",
  title: "Beacon amber",
  status: "exploratory",
  args: { accent: "#F5B95B" },
});
