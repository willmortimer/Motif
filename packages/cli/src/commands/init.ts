import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { resolveUserPath } from "@motif/project";

import { ExitCode } from "../exit-codes.ts";
import type { InitFlags } from "../parse-argv.ts";
import { CliError, writeJson, writeLine } from "../protocol.ts";
import {
  AGENTS_MD,
  CAPSULE_PACKAGE_JSON,
  EXAMPLE_DESIGN_TS,
  GITIGNORE,
  MOTIF_CONFIG_TS,
  PACKAGE_JSON,
} from "../templates/init-templates.ts";

export interface InitWrittenFile {
  path: string;
  action: "created" | "updated" | "skipped";
}

export interface InitResult {
  ok: true;
  mode: "integrated" | "capsule";
  projectRoot: string;
  files: InitWrittenFile[];
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function writeNewFile(
  absolutePath: string,
  contents: string,
  relativePath: string,
  files: InitWrittenFile[],
): Promise<void> {
  if (await pathExists(absolutePath)) {
    throw new CliError(
      `Refusing to overwrite existing file: ${relativePath}`,
      ExitCode.Usage,
      { path: relativePath },
    );
  }
  await mkdir(path.dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, contents, "utf8");
  files.push({ path: relativePath, action: "created" });
}

/**
 * Ensure Motif cache/tmp ignore entries exist without clobbering a full .gitignore.
 */
async function ensureGitignore(
  projectRoot: string,
  files: InitWrittenFile[],
): Promise<void> {
  const relativePath = ".gitignore";
  const absolutePath = path.join(projectRoot, relativePath);
  const required = [".motif/cache/", ".motif/tmp/"];

  if (!(await pathExists(absolutePath))) {
    await writeFile(absolutePath, GITIGNORE, "utf8");
    files.push({ path: relativePath, action: "created" });
    return;
  }

  const existing = await readFile(absolutePath, "utf8");
  const missing = required.filter((entry) => !existing.includes(entry));
  if (missing.length === 0) {
    files.push({ path: relativePath, action: "skipped" });
    return;
  }

  const separator = existing.endsWith("\n") || existing.length === 0 ? "" : "\n";
  const block = `${separator}\n# Motif generated workspaces\n${missing.join("\n")}\n`;
  await writeFile(absolutePath, `${existing}${block}`, "utf8");
  files.push({ path: relativePath, action: "updated" });
}

async function ensurePackageJson(
  projectRoot: string,
  capsule: boolean,
  files: InitWrittenFile[],
): Promise<void> {
  const relativePath = "package.json";
  const absolutePath = path.join(projectRoot, relativePath);
  if (await pathExists(absolutePath)) {
    files.push({ path: relativePath, action: "skipped" });
    return;
  }
  await writeFile(
    absolutePath,
    capsule ? CAPSULE_PACKAGE_JSON : PACKAGE_JSON,
    "utf8",
  );
  files.push({ path: relativePath, action: "created" });
}

async function scaffoldProject(
  projectRoot: string,
  capsule: boolean,
): Promise<InitWrittenFile[]> {
  const files: InitWrittenFile[] = [];

  await mkdir(projectRoot, { recursive: true });

  if (await pathExists(path.join(projectRoot, "motif.config.ts"))) {
    throw new CliError(
      `Motif project already initialized at ${projectRoot} (motif.config.ts exists).`,
      ExitCode.Usage,
      { projectRoot },
    );
  }

  await writeNewFile(
    path.join(projectRoot, "motif.config.ts"),
    MOTIF_CONFIG_TS,
    "motif.config.ts",
    files,
  );
  await writeNewFile(
    path.join(projectRoot, "designs", "example.design.ts"),
    EXAMPLE_DESIGN_TS,
    "designs/example.design.ts",
    files,
  );
  await writeNewFile(
    path.join(projectRoot, "AGENTS.md"),
    AGENTS_MD,
    "AGENTS.md",
    files,
  );
  await ensurePackageJson(projectRoot, capsule, files);
  await ensureGitignore(projectRoot, files);

  return files;
}

/**
 * Scaffold an integrated or capsule Motif project.
 */
export async function runInit(
  flags: InitFlags,
  options: { emit?: boolean } = {},
): Promise<InitResult> {
  const emit = options.emit ?? true;
  const baseRoot = resolveUserPath(flags.root ?? process.cwd());
  const projectRoot = flags.capsule ? path.join(baseRoot, "motif") : baseRoot;
  const mode = flags.capsule ? "capsule" : "integrated";

  const files = await scaffoldProject(projectRoot, flags.capsule);

  const result: InitResult = {
    ok: true,
    mode,
    projectRoot,
    files,
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Initialized Motif ${mode} project at ${projectRoot}`);
      for (const file of files) {
        writeLine(`  ${file.action.padEnd(7)} ${file.path}`);
      }
    }
  }

  return result;
}
