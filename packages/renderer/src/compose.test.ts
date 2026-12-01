import { describe, expect, it } from "vitest";

import { rings, pathToSvgD } from "@motif/geometry";

import {
  embedSymbol,
  namespaceIds,
  toMonochrome,
} from "./compose.ts";

const ringPath = rings({
  id: "ring",
  center: [50, 50],
  outerRadius: 40,
  innerRadius: 20,
});

const ringSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <path id="ring" d="${pathToSvgD(ringPath)}" fill="#c00" fill-rule="evenodd"/>
  <circle id="dot" cx="50" cy="50" r="4" fill="none" stroke="#c00"/>
</svg>`;

describe("namespaceIds", () => {
  it("prefixes ids and url/href references", () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
      <defs><linearGradient id="g"><stop offset="0" stop-color="#000"/></linearGradient></defs>
      <rect id="r" width="10" height="10" fill="url(#g)"/>
      <use href="#r"/>
    </svg>`;
    const out = namespaceIds(source, "a-");
    expect(out).toContain('id="a-g"');
    expect(out).toContain('id="a-r"');
    expect(out).toContain("url(#a-g)");
    expect(out).toContain('href="#a-r"');
  });
});

describe("embedSymbol", () => {
  it("namespaces duplicate ids from two embeds", () => {
    const a = embedSymbol(ringSvg, {
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      policy: "canvas",
      idNamespace: "left",
    });
    const b = embedSymbol(ringSvg, {
      x: 50,
      y: 0,
      width: 50,
      height: 50,
      policy: "canvas",
      idNamespace: "right",
    });
    expect(a).toContain('id="left-ring"');
    expect(b).toContain('id="right-ring"');
    expect(a).not.toContain('id="ring"');
    expect(b).not.toContain('id="ring"');
  });

  it("supports canvas, ink, and optical policies", () => {
    const canvas = embedSymbol(ringSvg, {
      x: 10,
      y: 20,
      width: 80,
      height: 80,
      policy: "canvas",
      idNamespace: "c",
    });
    expect(canvas).toContain('viewBox="0 0 100 100"');

    const ink = embedSymbol(ringSvg, {
      x: 10,
      y: 20,
      width: 80,
      height: 80,
      policy: "ink",
      idNamespace: "i",
      inkBounds: { x: 10, y: 10, width: 80, height: 80 },
    });
    expect(ink).toContain('viewBox="10 10 80 80"');

    const optical = embedSymbol(ringSvg, {
      x: 10,
      y: 20,
      width: 80,
      height: 80,
      policy: "optical",
      idNamespace: "o",
      inkBounds: { x: 10, y: 10, width: 80, height: 80 },
      opticalOffset: { x: 2, y: -3 },
    });
    expect(optical).toContain('viewBox="8 13 80 80"');
  });
});

describe("toMonochrome", () => {
  it("preserves holes (fill none and evenodd rings)", () => {
    const mono = toMonochrome(ringSvg, "#111111");
    expect(mono).toContain('fill="#111111"');
    expect(mono).toContain('fill-rule="evenodd"');
    expect(mono).toContain('fill="none"');
    expect(mono).toContain('stroke="#111111"');
    // Must not turn the hollow stroke circle into a filled disk via fill paint.
    expect(mono).toMatch(/<circle[^>]*fill="none"/);
  });
});
