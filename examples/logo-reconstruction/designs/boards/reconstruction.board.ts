import { defineBoard } from "motif";

/**
 * Reconstruction review board — original Kage seal vs adopted mark dependency graph.
 */
export default defineBoard({
  id: "reconstruction-review",
  title: "Kage reconstruction board",
  description:
    "Review sheet for the logo-reconstruction study: original seal and adopted mark.",
  tags: ["reconstruction", "kage", "board"],
  dependencies: ["kage-mark", "adopted-mark"],
  adapter: "svg-string",
  canvas: { width: 720, height: 220, background: "#F7F4EC" },
  render() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="220" viewBox="0 0 720 220" role="img" aria-label="Kage reconstruction">
  <rect width="720" height="220" fill="#F7F4EC"/>
  <text x="40" y="72" fill="#111111" font-family="ui-sans-serif,system-ui,sans-serif" font-size="32" font-weight="600">Kage reconstruction</text>
  <text x="40" y="112" fill="#4A5560" font-family="ui-sans-serif,system-ui,sans-serif" font-size="16">original seal → segment → trace → adopt</text>
  <text x="40" y="152" fill="#6B7280" font-family="ui-sans-serif,system-ui,sans-serif" font-size="14">designs: kage-mark · adopted-mark</text>
</svg>`;
  },
});
