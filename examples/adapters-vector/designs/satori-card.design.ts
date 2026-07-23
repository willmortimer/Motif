import { renderSatoriCard } from "@motif/adapter-satori";
import { defineDesign, defineVariant } from "motif";

/**
 * Satori fixture — layout card rendered once at module load (sync render()).
 * Adapter id: `satori` (alias `adapter-satori`).
 */
const defaultSvg = await renderSatoriCard({
  width: 240,
  height: 120,
  label: "Motif",
  background: "#0f172a",
  color: "#e2e8f0",
});

export default defineDesign({
  id: "satori-card",
  title: "Satori Card",
  description: "Minimal Satori object-tree card exported as SVG.",
  tags: ["adapter", "satori", "vector"],
  adapter: "satori",
  canvas: {
    width: 240,
    height: 120,
    background: "transparent",
  },
  args: {},
  render() {
    return defaultSvg;
  },
});

export const Default = defineVariant({
  id: "Default",
  title: "Default",
  status: "featured",
});
