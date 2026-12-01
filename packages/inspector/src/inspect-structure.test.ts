import { describe, expect, it } from "vitest";

import { inspectStructure } from "./inspect-structure.ts";

describe("inspectStructure", () => {
  it("reports element counts, ids, inherited paint, and holes", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100" fill="#222">
      <g id="mark">
        <path id="ring" d="M10 50 A40 40 0 1 1 90 50 A40 40 0 1 1 10 50 M30 50 A20 20 0 1 0 70 50 A20 20 0 1 0 30 50"
              fill-rule="evenodd"/>
        <rect id="hole" x="40" y="40" width="20" height="20" fill="none"/>
      </g>
    </svg>`;

    const report = inspectStructure(svg);
    expect(report.width).toBe(100);
    expect(report.height).toBe(100);
    expect(report.viewBox).toEqual([0, 0, 100, 100]);
    expect(report.elementCounts.path).toBe(1);
    expect(report.elementCounts.rect).toBe(1);
    expect(report.ids).toEqual(expect.arrayContaining(["mark", "ring", "hole"]));
    expect(report.duplicateIds).toEqual([]);

    const ringPaint = report.inheritedPaint.find((p) => p.id === "ring");
    expect(ringPaint?.paint.fill).toBe("#222");
    expect(ringPaint?.paint.inherited.fill).toBe(true);
    expect(ringPaint?.paint.fillRule).toBe("evenodd");

    expect(report.holes.some((h) => h.kind === "evenodd-subpaths")).toBe(true);
  });

  it("flags duplicate ids", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">
      <rect id="a" width="1" height="1"/>
      <circle id="a" cx="1" cy="1" r="1"/>
    </svg>`;
    const report = inspectStructure(svg);
    expect(report.duplicateIds).toEqual(["a"]);
  });
});
