import { describe, expect, it } from "vitest";

import { compareOptimizedPixels } from "./optimize-equivalence.ts";
import {
  optimizeSvg,
  optimizeSvgDetailed,
  SVG_OPTIMIZE_PROFILES,
} from "./optimize-svg.ts";
import { motifSvgVersion } from "./motif-svg.ts";

describe("SVG_OPTIMIZE_PROFILES", () => {
  it("lists the six Motif profiles", () => {
    expect(SVG_OPTIMIZE_PROFILES).toEqual([
      "editable-master",
      "production-logo",
      "favicon",
      "embedded-component",
      "board",
      "archival",
    ]);
  });
});

describe("optimizeSvg profiles", () => {
  const dirty = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" onclick="alert(1)">
      <!-- keep? -->
      <script>evil()</script>
      <rect width="10" height="10" fill="red"/>
    </svg>`;

  it("strips comments and scripts in production mode", () => {
    const clean = optimizeSvg(dirty, { mode: "production" });
    expect(clean).not.toContain("<!--");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("onclick");
    expect(clean).toContain("<rect");
  });

  it("preserves comments in editable mode", () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg"><!-- note --><rect width="1" height="1"/></svg>`;
    expect(optimizeSvg(source, { mode: "editable" })).toContain("<!--note-->");
  });

  it("editable-master does not rewrite path d data", () => {
    const d =
      "M10.123456 10.654321 C20.1 20.2 30.3 40.4 50.5 60.6 Z";
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
      <!-- author note -->
      <path id="mark" d="${d}" fill="#111"/>
    </svg>`;
    const out = optimizeSvg(source, { profile: "editable-master" });
    expect(out).toContain(d);
    expect(out).toContain("<!--author note-->");
    expect(out).toContain('id="mark"');
  });

  it("production-logo returns a new string and leaves the caller source untouched", () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8">
      <!-- drop -->
      <rect x="1" y="1" width="6" height="6" fill="#0a0"/>
    </svg>`;
    const snapshot = source;
    const out = optimizeSvg(source, { profile: "production-logo" });
    expect(source).toBe(snapshot);
    expect(out).not.toBe(source);
    expect(out).not.toContain("<!--");
    expect(out.toLowerCase()).toContain("rect");
  });

  it("runs structural equivalence after production profiles", () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
      <rect width="16" height="16" fill="#fff"/>
    </svg>`;
    const detailed = optimizeSvgDetailed(source, { profile: "favicon" });
    expect(detailed.equivalence?.ok).toBe(true);
    expect(detailed.equivalence?.sameViewBox).toBe(true);
    expect(detailed.equivalence?.noScript).toBe(true);
    expect(detailed.equivalence?.noExternalHref).toBe(true);
  });
});

describe("compareOptimizedPixels", () => {
  it("matches PNG hashes for whitespace/comment-only changes when motif-svg exists", () => {
    const version = motifSvgVersion();
    if (!version.available) {
      // Binary absent: skip rather than fail (CI without native build).
      expect(version.available).toBe(false);
      return;
    }

    const input = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
  <!-- commentary -->
  <rect x="4" y="4" width="24" height="24" fill="#112233"/>
</svg>`;
    // Production minify of comments/whitespace should be pixel-identical.
    const optimized = optimizeSvg(input, {
      profile: "production-logo",
      checkEquivalence: true,
    });
    const compare = compareOptimizedPixels(input, optimized, 32);
    expect(compare.performed).toBe(true);
    expect(compare.matched).toBe(true);
  });
});
