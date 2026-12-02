import path from "node:path";

import {
  discoverAssets,
  discoverInventory,
  discoverTokens,
  extractPaletteFromImage,
  inspectPalette,
  resolveProjectRoot,
  resolveUserPath,
} from "@motif/project";

import { ExitCode } from "../exit-codes.ts";
import type { DiscoverFlags, PaletteFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";

export async function runDiscover(flags: DiscoverFlags): Promise<void> {
  const root = await resolveDiscoverRoot(flags.root);

  if (flags.action === "assets") {
    const assets = await discoverAssets(root);
    if (flags.json) {
      writeJson({
        ok: true,
        readOnly: true,
        projectRoot: root,
        assets,
      });
      return;
    }
    writeLine(`Project: ${root}`);
    writeLine("Assets:");
    for (const asset of assets) {
      writeLine(`  ${asset}`);
    }
    return;
  }

  if (flags.action === "tokens") {
    const colors = await discoverTokens(root);
    if (flags.json) {
      writeJson({
        ok: true,
        readOnly: true,
        projectRoot: root,
        colors,
      });
      return;
    }
    writeLine(`Project: ${root}`);
    writeLine("Tokens:");
    for (const color of colors) {
      writeLine(
        `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
      );
    }
    return;
  }

  // Full inventory is always read-only; --dry-run affirms that contract.
  const report = await discoverInventory({ root, mode: "all" });
  if (flags.json) {
    writeJson({ ok: true, ...report });
    return;
  }
  writeLine(`Project: ${report.projectRoot}`);
  writeLine(`Read-only: ${report.readOnly}`);
  writeLine(`Assets: ${report.assets.length}`);
  for (const asset of report.assets) {
    writeLine(`  ${asset}`);
  }
  writeLine(`Colors: ${report.colors.length}`);
  for (const color of report.colors) {
    writeLine(
      `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
    );
  }
}

export async function runPalette(flags: PaletteFlags): Promise<void> {
  if (flags.action === "extract") {
    const image = flags.image;
    if (image === undefined) {
      throw new CliError(
        "Usage: motif palette extract <image> [--json] [--root dir]",
        ExitCode.Usage,
      );
    }
    const imagePath = resolveUserPath(image);
    let colors;
    try {
      colors = await extractPaletteFromImage(imagePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(message, ExitCode.Usage);
    }
    if (flags.json) {
      writeJson({
        ok: true,
        readOnly: true,
        image: imagePath,
        colors,
      });
      return;
    }
    writeLine(`Image: ${imagePath}`);
    for (const color of colors) {
      writeLine(
        `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
      );
    }
    return;
  }

  const root = await resolveDiscoverRoot(flags.root);
  const colors = await inspectPalette(root);
  if (flags.json) {
    writeJson({
      ok: true,
      readOnly: true,
      projectRoot: root,
      colors,
    });
    return;
  }
  writeLine(`Project: ${root}`);
  writeLine("Palette (source, not adopted):");
  for (const color of colors) {
    writeLine(
      `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
    );
  }
}

async function resolveDiscoverRoot(rootFlag: string | undefined): Promise<string> {
  const start =
    rootFlag !== undefined ? resolveUserPath(rootFlag) : path.resolve(process.cwd());
  const resolved = await resolveProjectRoot(start);
  return resolved.root;
}
