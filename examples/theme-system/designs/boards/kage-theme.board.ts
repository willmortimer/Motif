import { defineBoard } from "motif";

import { kageThemeSheet } from "../theme-sheet.ts";

/**
 * Brand theme sheet board for the Kage identity.
 * Swatches mirror palette roles from the identity module.
 */
export default defineBoard({
  id: "kage-theme",
  title: "Kage brand theme",
  adapter: "svg-string",
  canvas: { width: 1200, height: 820 },
  async render({ artifact }) {
    const mark = await artifact("kage-mark", "signal");
    const svg = mark.svg;
    const sheet = kageThemeSheet;

    const swatches = [
      { role: "foreground", label: "Foreground", color: "#f5f1e8" },
      { role: "background", label: "Background", color: "#17283a" },
      { role: "accent", label: "Accent", color: "#48dc87" },
      { role: "shadow", label: "Shadow", color: "#0d1218" },
    ];

    const swatchMarkup = swatches
      .map((swatch, index) => {
        const x = 48 + index * 140;
        return `<g>
  <rect x="${x}" y="440" width="96" height="96" rx="12" fill="${swatch.color}" stroke="#e4e4e7"/>
  <text x="${x}" y="560" font-family="sans-serif" font-size="12" fill="#52525b">${swatch.label}</text>
  <text x="${x}" y="578" font-family="monospace" font-size="11" fill="#71717a">${swatch.role}</text>
</g>`;
      })
      .join("\n");

    const markInner = svg
      ? svg.replace(/^[\s\S]*?<svg[^>]*>/i, "").replace(/<\/svg>\s*$/i, "")
      : `<text x="0" y="32" font-family="sans-serif" font-size="14">missing mark</text>`;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="820" viewBox="0 0 1200 820">
  <rect width="1200" height="820" fill="#ffffff"/>
  <text x="48" y="56" font-family="sans-serif" font-size="28" fill="#111827">Kage brand theme</text>
  <text x="48" y="84" font-family="sans-serif" font-size="14" fill="#6b7280">identity: kage · theme axes: default, mono</text>
  <text x="48" y="108" font-family="monospace" font-size="11" fill="#9ca3af">${sheet.trim().replace(/\n/g, " ")}</text>
  <rect x="48" y="140" width="320" height="280" rx="16" fill="#f4f4f5" stroke="#e4e4e7"/>
  <g transform="translate(100 190) scale(0.55)">${markInner}</g>
  ${swatchMarkup}
</svg>`;
  },
});