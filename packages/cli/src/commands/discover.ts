import type { DiscoverMode } from "@motif/project";
import {
  discoverInventory,
  extractPaletteFromImage,
  inspectPalette,
  resolveUserPath,
} from "@motif/project";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { DiscoverFlags, PaletteFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";

export async function runDiscover(flags: DiscoverFlags): Promise<void> {
  const project = await loadProjectCli(flags.root);
  const root = project.root;
  const config = project.config;

  const runInventory = async (mode: DiscoverMode) => {
    try {
      return await discoverInventory({ root, mode, config });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("hostRoot requires include")) {
        throw new CliError(message, ExitCode.Usage);
      }
      throw error;
    }
  };

  if (flags.action === "assets") {
    const report = await runInventory("assets");
    if (flags.json) {
      writeJson({
        ok: true,
        readOnly: true,
        projectRoot: report.projectRoot,
        ...(report.hostRoot !== undefined ? { hostRoot: report.hostRoot } : {}),
        assets: report.assets,
      });
      return;
    }
    writeLine(`Project: ${report.projectRoot}`);
    if (report.hostRoot !== undefined) {
      writeLine(`Host: ${report.hostRoot}`);
    }
    writeLine("Assets:");
    for (const asset of report.assets) {
      writeLine(`  ${asset}`);
    }
    return;
  }

  if (flags.action === "tokens") {
    const report = await runInventory("tokens");
    if (flags.json) {
      writeJson({
        ok: true,
        readOnly: true,
        projectRoot: report.projectRoot,
        ...(report.hostRoot !== undefined ? { hostRoot: report.hostRoot } : {}),
        colors: report.colors,
      });
      return;
    }
    writeLine(`Project: ${report.projectRoot}`);
    if (report.hostRoot !== undefined) {
      writeLine(`Host: ${report.hostRoot}`);
    }
    writeLine("Tokens:");
    for (const color of report.colors) {
      writeLine(
        `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
      );
    }
    return;
  }

  // Full inventory is always read-only; --dry-run affirms that contract.
  const report = await runInventory("all");
  if (flags.json) {
    writeJson({ ok: true, ...report });
    return;
  }
  writeLine(`Project: ${report.projectRoot}`);
  if (report.hostRoot !== undefined) {
    writeLine(`Host: ${report.hostRoot}`);
  }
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

  const project = await loadProjectCli(flags.root);
  let colors;
  try {
    colors = await inspectPalette(project.root, { config: project.config });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("hostRoot requires include")) {
      throw new CliError(message, ExitCode.Usage);
    }
    throw error;
  }
  if (flags.json) {
    writeJson({
      ok: true,
      readOnly: true,
      projectRoot: project.root,
      colors,
    });
    return;
  }
  writeLine(`Project: ${project.root}`);
  writeLine("Palette (source, not adopted):");
  for (const color of colors) {
    writeLine(
      `  [${color.kind}] ${color.name}  ${color.original}  (${color.provenance})`,
    );
  }
}
