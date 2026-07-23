import { access, rm } from "node:fs/promises";
import path from "node:path";

import { resolveProjectRoot } from "@motif/project";

import type { CleanFlags } from "../parse-argv.ts";
import { writeJson, writeLine } from "../protocol.ts";

const DEFAULT_CLEAN_TARGETS = [".motif/cache", ".motif/tmp"] as const;

export interface CleanResult {
  ok: true;
  removed: string[];
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function relativeMotifPath(projectRoot: string, absolutePath: string): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath.split(path.sep).join("/");
  }
  return relative.split(path.sep).join("/");
}

function collectCleanTargets(flags: CleanFlags): string[] {
  const targets: string[] = [...DEFAULT_CLEAN_TARGETS];
  if (flags.output) {
    targets.push(".motif/output");
  }
  if (flags.screenshots) {
    targets.push(".motif/screenshots");
  }
  return targets;
}

export async function runClean(
  flags: CleanFlags,
  options: { emit?: boolean } = {},
): Promise<CleanResult> {
  const emit = options.emit ?? true;
  const { root: projectRoot } = await resolveProjectRoot(
    flags.root ?? process.cwd(),
  );
  const removed: string[] = [];

  for (const target of collectCleanTargets(flags)) {
    const absolutePath = path.join(projectRoot, target);
    if (!(await pathExists(absolutePath))) {
      continue;
    }

    await rm(absolutePath, { recursive: true, force: true });
    removed.push(relativeMotifPath(projectRoot, absolutePath));
  }

  const result: CleanResult = { ok: true, removed };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else if (removed.length === 0) {
      writeLine("Nothing to clean.");
    } else {
      writeLine("Removed:");
      for (const entry of removed) {
        writeLine(`  ${entry}`);
      }
    }
  }

  return result;
}
