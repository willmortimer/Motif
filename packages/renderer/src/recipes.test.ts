import { describe, expect, it } from "vitest";

import { encodeIcns } from "./icns.ts";
import { encodeIco } from "./ico.ts";
import {
  buildRecipeBundle,
  exportFaviconBundle,
  exportMark,
} from "./export.ts";
import { rasterizeSvgToPng } from "./rasterize.ts";
import { composeAppMockupBoard, composeSafeAreaBoard } from "./boards/index.ts";

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#112233"/>
  <circle cx="50" cy="50" r="30" fill="#ff9900"/>
</svg>`;

describe("ICO / ICNS", () => {
  it("encodes a multi-size ICO", () => {
    const png16 = rasterizeSvgToPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>`,
      { renderer: "resvg-js" },
    );
    const png32 = rasterizeSvgToPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="blue"/></svg>`,
      { renderer: "resvg-js" },
    );
    const ico = encodeIco([
      { width: 16, height: 16, png: png16.data },
      { width: 32, height: 32, png: png32.data },
    ]);
    expect(ico[2]).toBe(1); // type icon little-endian low byte
    expect(ico[4]).toBe(2); // count
    expect(ico.byteLength).toBeGreaterThan(png16.data.byteLength);
  });

  it("encodes an ICNS with PNG payloads", () => {
    const png = rasterizeSvgToPng(
      `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="green"/></svg>`,
      { renderer: "resvg-js" },
    );
    const icns = encodeIcns([{ type: "ic07", png: png.data }]);
    expect(Buffer.from(icns.subarray(0, 4)).toString("ascii")).toBe("icns");
    expect(icns.byteLength).toBe(8 + 8 + png.data.byteLength);
  });
});

describe("production recipes", () => {
  it("favicon bundle includes ico, webmanifest, and provenance", () => {
    const bundle = exportFaviconBundle({
      svg: markSvg,
      designId: "hello",
      variantId: "Primary",
      name: "Hello",
    });
    const paths = bundle.files.map((file) => file.relativePath);
    expect(paths).toEqual(
      expect.arrayContaining([
        "favicon.svg",
        "favicon.ico",
        "favicon-16x16.png",
        "favicon-32x32.png",
        "apple-touch-icon.png",
        "android-chrome-192x192.png",
        "android-chrome-512x512.png",
        "site.webmanifest",
        "provenance.json",
      ]),
    );
  });

  it(
    "ios/android/macos/social bundles produce expected roots",
    () => {
      const base = {
        svg: markSvg,
        designId: "hello",
        variantId: "Primary",
      };
      const ios = buildRecipeBundle("ios-app-icon", base);
      expect(
        ios.files.some((file) =>
          file.relativePath.endsWith("AppIcon.appiconset/Contents.json"),
        ),
      ).toBe(true);

      const android = buildRecipeBundle("android-icon", base);
      expect(
        android.files.some((file) =>
          file.relativePath.includes("mipmap-xxxhdpi/ic_launcher.png"),
        ),
      ).toBe(true);

      const macos = buildRecipeBundle("macos-icon", base);
      expect(
        macos.files.some((file) => file.relativePath === "AppIcon.icns"),
      ).toBe(true);

      const social = buildRecipeBundle("social-card", base);
      expect(
        social.files.some((file) => file.relativePath === "og-1200x630.png"),
      ).toBe(true);
    },
    60_000,
  );

  it("keeps legacy mark export API", () => {
    const result = exportMark({ svg: markSvg, includePng: true });
    expect(result.recipe).toBe("mark");
    expect(result.png?.data[0]).toBe(0x89);
  });
});

describe("preview boards", () => {
  it("composes safe-area and app-mockup boards", () => {
    const safe = composeSafeAreaBoard({
      title: "Hello",
      designId: "hello",
      markSvg,
    });
    expect(safe).toContain("iOS mask preview");
    expect(safe).toContain("Android adaptive");

    const mockup = composeAppMockupBoard({
      title: "Hello",
      designId: "hello",
      markSvg,
      productName: "Hello",
    });
    expect(mockup).toContain("Light application chrome");
    expect(mockup).toContain("Dark application chrome");
  });
});
