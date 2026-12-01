import { defineDesign, defineVariant } from "motif";

interface WordmarkArgs {
  foreground: string;
  field: string;
}

/**
 * Kage wordmark — semantic SVG text for the brand name.
 *
 * Live gallery preview keeps editable characters. Production outlines and
 * license recording live in Python: `motif_server.typography` (`register_font`,
 * `export_wordmark`, `compose_lockup`). Register a project font there, then
 * export `mode: "outline"` or `mode: "semantic"`; the font license id is
 * written onto the artifact.
 */
export default defineDesign<WordmarkArgs>({
  id: "kage-wordmark",
  title: "Kage Wordmark",
  description:
    "Semantic wordmark for Kage. Outline and license export: motif_server.typography.",
  tags: ["kage", "brand", "wordmark", "typography"],
  adapter: "svg-string",
  canvas: {
    width: 640,
    height: 240,
    background: "transparent",
  },
  args: {
    foreground: { type: "color", default: "#f5f1e8" },
    field: { type: "color", default: "#17283a" },
  },
  render(ctx) {
    const { foreground, field } = ctx.args;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240">
  <title>Kage</title>
  <rect width="640" height="240" fill="${field}"/>
  <text
    x="48"
    y="148"
    fill="${foreground}"
    font-family="MotifFixture, ui-sans-serif, system-ui, sans-serif"
    font-size="96"
    font-weight="600"
    letter-spacing="0.04em"
  >Kage</text>
</svg>`;
  },
});

export const OnField = defineVariant({
  id: "on-field",
  title: "Kage on field",
  status: "featured",
  tags: ["brand", "wordmark"],
});

export const Inverse = defineVariant({
  id: "inverse",
  title: "Kage inverse",
  status: "candidate",
  tags: ["brand", "wordmark"],
  args: {
    foreground: "#17283a",
    field: "#f5f1e8",
  },
});
