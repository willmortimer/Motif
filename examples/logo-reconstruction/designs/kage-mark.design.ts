import { defineDesign, defineVariant } from "motif";

/**
 * Original Kage seal — authored geometric mark (ring + six radial sectors).
 * No third-party logo assets; synthetic brand for reconstruction studies.
 */
export default defineDesign({
  id: "kage-mark",
  title: "Kage seal",
  description:
    "Original geometric seal: outer ring and six equal radial sectors around a shared center.",
  tags: ["kage", "seal", "reconstruction", "original"],
  adapter: "svg-string",
  canvas: {
    width: 256,
    height: 256,
    background: "transparent",
  },
  args: {
    ink: { type: "color", default: "#111111" },
    paper: { type: "color", default: "#F7F4EC" },
    surface: {
      type: "boolean",
      default: false,
    },
  },
  render(ctx) {
    const ink = String(ctx.args.ink);
    const paper = String(ctx.args.paper);
    const surface = Boolean(ctx.args.surface);
    const cx = 128;
    const cy = 128;
    const outer = 96;
    const inner = 42;
    const sectors = 6;
    const span = 40;
    const wedges: string[] = [];
    for (let i = 0; i < sectors; i += 1) {
      const start = ((-90 + i * 60) * Math.PI) / 180;
      const end = ((-90 + i * 60 + span) * Math.PI) / 180;
      const x0 = cx + outer * Math.cos(start);
      const y0 = cy + outer * Math.sin(start);
      const x1 = cx + outer * Math.cos(end);
      const y1 = cy + outer * Math.sin(end);
      wedges.push(
        `<path d="M ${cx} ${cy} L ${x0.toFixed(3)} ${y0.toFixed(3)} A ${outer} ${outer} 0 0 1 ${x1.toFixed(3)} ${y1.toFixed(3)} Z" fill="${ink}"/>`,
      );
    }
    const backdrop = surface
      ? `<rect width="256" height="256" fill="${paper}"/>\n  `
      : "";
    const hubFill = surface ? paper : "none";
    const wedgeMarkup = surface
      ? wedges.join("\n  ")
      : `<defs><mask id="kage-hub"><rect width="256" height="256" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${inner}" fill="#000"/></mask></defs>\n  <g mask="url(#kage-hub)">\n  ${wedges.join("\n  ")}\n  </g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" role="img" aria-label="Kage seal">
  ${backdrop}<circle cx="${cx}" cy="${cy}" r="${outer}" fill="none" stroke="${ink}" stroke-width="10"/>
  ${wedgeMarkup}
  <circle cx="${cx}" cy="${cy}" r="${inner}" fill="${hubFill}" stroke="${ink}" stroke-width="6"/>
</svg>
`;
  },
});

export const Default = defineVariant({
  id: "default",
  title: "Default ink",
  status: "featured",
  args: {},
});

export const Presentation = defineVariant({
  id: "presentation",
  title: "Paper presentation",
  status: "candidate",
  tags: ["board", "presentation"],
  args: { surface: true },
});

export const Midnight = defineVariant({
  id: "midnight",
  title: "Midnight",
  status: "candidate",
  args: { ink: "#0B0F14", paper: "#E8EEF2" },
});