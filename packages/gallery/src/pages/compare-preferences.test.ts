import { describe, expect, it } from "vitest";

import {
  findComparePreferenceForPair,
  winningSelectorForPreference,
} from "./compare-preferences.ts";
import type { ComparePreferenceRecord } from "../store.ts";

const sample: readonly ComparePreferenceRecord[] = [
  { left: "a/default", right: "a/alt", choice: "left" },
  { left: "b/default", right: "b/alt", choice: "right" },
  { left: "a/default", right: "a/alt", choice: "right" },
];

describe("findComparePreferenceForPair", () => {
  it("returns the latest record for the exact pair", () => {
    const found = findComparePreferenceForPair(sample, "a/default", "a/alt");
    expect(found?.choice).toBe("right");
  });

  it("returns undefined when no record exists", () => {
    expect(
      findComparePreferenceForPair(sample, "missing/one", "missing/two"),
    ).toBeUndefined();
  });

  it("does not match reversed selector order", () => {
    expect(
      findComparePreferenceForPair(sample, "a/alt", "a/default"),
    ).toBeUndefined();
  });
});

describe("winningSelectorForPreference", () => {
  it("maps left and right choices to selectors", () => {
    const leftWin: ComparePreferenceRecord = {
      left: "mark/primary",
      right: "mark/alt",
      choice: "left",
    };
    expect(winningSelectorForPreference(leftWin)).toBe("mark/primary");
    expect(
      winningSelectorForPreference({ ...leftWin, choice: "right" }),
    ).toBe("mark/alt");
  });
});