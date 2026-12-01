import { describe, expect, it } from "vitest";

import { exportAppIcon, exportMark } from "./export.ts";

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#ff0000" />
</svg>`;

describe("exportMark", () => {
  it("returns normalized SVG and optional PNG", () => {
    const result = exportMark({ svg: markSvg, includePng: true });

    expect(result.recipe).toBe("mark");
    expect(result.width).toBe(100);
    expect(result.height).toBe(100);
    expect(result.svg).toContain("<svg");
    expect(result.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.png?.width).toBe(100);
    expect(result.png?.height).toBe(100);
    expect(result.png?.data[0]).toBe(0x89);
  });
});

describe("exportAppIcon", () => {
  it("composes a 1024×1024 icon with inset mark and default dark background", () => {
    const result = exportAppIcon({ svg: markSvg, includePng: true });

    expect(result.recipe).toBe("app-icon");
    expect(result.width).toBe(1024);
    expect(result.height).toBe(1024);
    expect(result.background).toBe("#1a1a1a");
    expect(result.svg).toContain('width="1024"');
    expect(result.svg).toContain('height="1024"');
    expect(result.svg).toContain('fill="#1a1a1a"');
    expect(result.svg).toContain('transform="translate(84 84)');
    expect(result.svg).not.toMatch(/clip-path|mask/i);
    expect(result.png?.width).toBe(1024);
    expect(result.png?.height).toBe(1024);
  });

  it("uses canvas background when provided", () => {
    const result = exportAppIcon({
      svg: markSvg,
      canvas: { width: 100, height: 100, background: "#336699" },
    });

    expect(result.background).toBe("#336699");
    expect(result.svg).toMatch(/fill="#(?:336699|369)"/);
  });
});
