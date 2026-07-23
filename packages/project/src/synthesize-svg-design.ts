import type { DesignDefinition } from "@motif/core";
import path from "node:path";

export function designIdFromSvgPath(filePath: string): string {
  const basename = path.basename(filePath);
  return basename.slice(0, -path.extname(basename).length);
}

export function synthesizeSvgDesign(
  filePath: string,
  absolutePath: string,
): DesignDefinition {
  const id = designIdFromSvgPath(filePath);

  return {
    id,
    title: id,
    adapter: "raw-svg",
    canvas: {
      width: 1,
      height: 1,
    },
    args: {},
    render() {
      return absolutePath;
    },
  };
}
