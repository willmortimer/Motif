import type { CSSProperties } from "react";

import type { PreviewOptions } from "../types.ts";

export function previewBackgroundStyle(options: PreviewOptions): CSSProperties {
  switch (options.background) {
    case "light":
      return { backgroundColor: "#ffffff" };
    case "dark":
      return { backgroundColor: "#1f1f24" };
    case "custom":
      return { backgroundColor: options.customColor };
    case "transparent":
      return {};
    default: {
      const exhaustive: never = options.background;
      return exhaustive;
    }
  }
}

export function previewSurfaceClass(background: PreviewOptions["background"]): string {
  return background === "transparent"
    ? "checkerboard"
    : "";
}