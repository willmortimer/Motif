import { access } from "node:fs/promises";
import path from "node:path";

import { CONFIG_FILENAMES } from "./constants.ts";

export interface ResolvedProjectRoot {
  readonly root: string;
  readonly configPath: string | undefined;
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve a user-supplied path relative to the invoking shell directory when
 * available. pnpm/npm often execute package scripts with a different cwd.
 */
export function resolveUserPath(userPath: string): string {
  if (path.isAbsolute(userPath)) {
    return userPath;
  }

  const pwd = process.env.PWD;
  const base =
    pwd !== undefined &&
    pwd.length > 0 &&
    path.resolve(pwd) !== path.resolve(process.cwd())
      ? pwd
      : process.cwd();

  return path.resolve(base, userPath);
}

/**
 * Walk upward from `startDir` for a Motif config file.
 * Falls back to `startDir` when none is found.
 */
export async function resolveProjectRoot(
  startDir?: string,
): Promise<ResolvedProjectRoot> {
  const start =
    startDir !== undefined
      ? resolveUserPath(startDir)
      : path.resolve(process.cwd());
  let current = start;

  while (true) {
    for (const filename of CONFIG_FILENAMES) {
      const candidate = path.join(current, filename);
      if (await pathExists(candidate)) {
        return { root: current, configPath: candidate };
      }
    }

    // A host repository keeps the Motif project in motif/.
    const capsuleDir = path.join(current, "motif");
    for (const filename of CONFIG_FILENAMES) {
      const candidate = path.join(capsuleDir, filename);
      if (await pathExists(candidate)) {
        return { root: capsuleDir, configPath: candidate };
      }
    }

    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }

  return { root: start, configPath: undefined };
}
