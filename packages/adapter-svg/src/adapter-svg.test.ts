import { describe, expect, it } from "vitest";

import { adaptRawSvg, adaptSvgString } from "./index.ts";

describe("@motif/adapter-svg", () => {
  const svg =
    '<svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';

  it("normalizes raw and string SVG helpers identically", () => {
    const raw = adaptRawSvg(svg);
    const string = adaptSvgString(svg);

    expect(raw.hash).toBe(string.hash);
    expect(raw.svg).toBe(string.svg);
  });
});
