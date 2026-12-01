import { describe, expect, it } from "vitest";

import { ladderFrameDimensions } from "./compare-ladder.ts";

describe("ladderFrameDimensions", () => {
  it("caps the longest edge at 16 and 32", () => {
    expect(ladderFrameDimensions(200, 100, 16)).toEqual({ width: 16, height: 8 });
    expect(ladderFrameDimensions(200, 100, 32)).toEqual({ width: 32, height: 16 });
  });

  it("returns native canvas size for the native step", () => {
    expect(ladderFrameDimensions(512, 256, "native")).toEqual({
      width: 512,
      height: 256,
    });
  });
});