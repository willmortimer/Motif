import { describe, expect, it } from "vitest";

import { appendStudy, createStudyFromLocalFile } from "./studies.ts";

describe("appendStudy", () => {
  it("append study does not remove the previous study", () => {
    const first = createStudyFromLocalFile(
      new File([], "first.png", { type: "image/png" }),
      "blob:first",
    );
    const second = createStudyFromLocalFile(
      new File([], "second.png", { type: "image/png" }),
      "blob:second",
    );

    const next = appendStudy([first], second);

    expect(next).toHaveLength(2);
    expect(next[0]?.id).toBe(first.id);
    expect(next[1]?.id).toBe(second.id);
  });
});

describe("createStudyFromLocalFile", () => {
  it("records only the import stage", () => {
    const study = createStudyFromLocalFile(
      new File([], "mark.png", { type: "image/png" }),
      "blob:mark",
    );
    expect(study.stages).toEqual(["import"]);
    expect(study.label).toBe("mark.png");
  });
});