import { defineBoard } from "motif";

/**
 * Project board — declares design dependencies for `motif graph`.
 */
export default defineBoard({
  id: "north-review",
  title: "North review sheet",
  description: "Lightweight review board listing showcase designs.",
  tags: ["showcase", "board"],
  dependencies: ["north-mark", "north-field", "north-badge"],
  adapter: "svg-string",
  canvas: { width: 720, height: 200, background: "#0f172a" },
  render() {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="200" viewBox="0 0 720 200" role="img" aria-label="North review">
  <rect width="720" height="200" fill="#0f172a"/>
  <text x="40" y="88" fill="#f8fafc" font-family="ui-sans-serif,system-ui,sans-serif" font-size="36" font-weight="600">Northmark showcase</text>
  <text x="40" y="132" fill="#94a3b8" font-family="ui-sans-serif,system-ui,sans-serif" font-size="16">mark · field · badge · boards · export · graph</text>
</svg>`;
  },
});
