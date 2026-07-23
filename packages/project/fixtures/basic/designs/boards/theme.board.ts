import { defineBoard } from "@motif/core";

/**
 * Fixture board: brand-theme sheet for the hello design.
 * Built-in CLI boards (`brand-theme`, etc.) cover the same layout without a module.
 */
export default defineBoard({
  id: "theme",
  title: "Theme Board",
  adapter: "svg-string",
  canvas: { width: 1200, height: 780 },
  async render({ artifact }) {
    const mark = await artifact("hello", "Primary");
    const svg = mark.svg;
    if (!svg) {
      return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780"><text x="40" y="60">missing mark</text></svg>`;
    }

    // Lightweight inline sheet so the fixture board works without importing @motif/renderer.
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="780" viewBox="0 0 1200 780">
  <rect width="1200" height="780" fill="#ffffff"/>
  <text x="48" y="56" font-family="sans-serif" font-size="28" fill="#111">Theme Board</text>
  <text x="48" y="84" font-family="sans-serif" font-size="14" fill="#666">hello · brand theme</text>
  <rect x="48" y="120" width="280" height="280" rx="16" fill="#f4f4f5" stroke="#e4e4e7"/>
  <g transform="translate(88 160) scale(2)">${inner}</g>
  <rect x="48" y="440" width="64" height="64" rx="8" fill="#ff0000" stroke="#e4e4e7"/>
  <text x="48" y="528" font-family="sans-serif" font-size="12" fill="#27272a">color</text>
  <text x="48" y="546" font-family="monospace" font-size="12" fill="#71717a">#ff0000</text>
</svg>`;
  },
});
