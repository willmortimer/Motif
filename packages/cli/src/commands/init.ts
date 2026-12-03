import { existsSync, lstatSync, readdirSync } from "node:fs";
import {
  access,
  mkdir,
  readFile,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

import { resolveUserPath } from "@motif/project";

import { ExitCode } from "../exit-codes.ts";
import type { InitFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import {
  resolveManifestPath,
  resolveMotifRuntime,
} from "../python-bin.ts";
import { installCapsuleSkills } from "../templates/capsule-skills.ts";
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

interface PlannedCreate {
  relativePath: string;
  absolutePath: string;
}

/**
 * Paths that would be created from scratch. Skipped or merged files are omitted.
 */
async function plannedCreates(
  projectRoot: string,
  capsule: boolean,
): Promise<PlannedCreate[]> {
  const planned: PlannedCreate[] = [
    {
      relativePath: "motif.config.ts",
      absolutePath: path.join(projectRoot, "motif.config.ts"),
    },
    {
      relativePath: "designs/example.design.ts",
      absolutePath: path.join(projectRoot, "designs", "example.design.ts"),
    },
  ];

  const agentsAbsolute = path.join(projectRoot, "AGENTS.md");
  const agentsExists = await pathExists(agentsAbsolute);
  const integrated = !capsule;
  if (integrated && agentsExists) {
    // Integrated mode skips an existing host AGENTS.md later.
  } else {
    planned.push({
      relativePath: "AGENTS.md",
      absolutePath: agentsAbsolute,
    });
  }

  const packageJsonAbsolute = path.join(projectRoot, "package.json");
  if (!(await pathExists(packageJsonAbsolute))) {
    planned.push({
      relativePath: "package.json",
      absolutePath: packageJsonAbsolute,
    });
  }

  const gitignoreAbsolute = path.join(projectRoot, ".gitignore");
  if (!(await pathExists(gitignoreAbsolute))) {
    planned.push({
      relativePath: ".gitignore",
      absolutePath: gitignoreAbsolute,
    });
  }

  return planned;
}

async function assertPreflight(
  projectRoot: string,
  capsule: boolean,
): Promise<void> {
  const creates = await plannedCreates(projectRoot, capsule);
  const conflicts: string[] = [];
  for (const entry of creates) {
    if (await pathExists(entry.absolutePath)) {
      conflicts.push(entry.relativePath);
    }
  }
  if (conflicts.length > 0) {
    throw new CliError(
      `Refusing to initialize: would overwrite existing file(s): ${conflicts.join(", ")}`,
      ExitCode.Usage,
      { projectRoot, paths: conflicts },
    );
  }
}

async function writeCreatedFile(
  absolutePath: string,
  contents: string,
  relativePath: string,
  files: InitWrittenFile[],
): Promise<void> {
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
  const required = [
    "node_modules/",
    ".motif/cache/",
    ".motif/tmp/",
    ".motif/objects/",
    ".motif/motif.sqlite",
    ".motif/output/",
  ];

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

async function ensureAgentsMd(
  projectRoot: string,
  capsule: boolean,
  files: InitWrittenFile[],
): Promise<void> {
  const relativePath = "AGENTS.md";
  const absolutePath = path.join(projectRoot, relativePath);
  if (!capsule && (await pathExists(absolutePath))) {
    files.push({ path: relativePath, action: "skipped" });
    writeDiagnostic(
      `Skipped ${relativePath}: file already exists in the host repository.`,
    );
    return;
  }
  await writeCreatedFile(absolutePath, AGENTS_MD, relativePath, files);
}

async function scaffoldProject(
  projectRoot: string,
  capsule: boolean,
): Promise<InitWrittenFile[]> {
  const files: InitWrittenFile[] = [];

  await mkdir(projectRoot, { recursive: true });
  await assertPreflight(projectRoot, capsule);

  await writeCreatedFile(
    path.join(projectRoot, "motif.config.ts"),
    MOTIF_CONFIG_TS,
    "motif.config.ts",
    files,
  );
  await writeCreatedFile(
    path.join(projectRoot, "designs", "example.design.ts"),
    EXAMPLE_DESIGN_TS,
    "designs/example.design.ts",
    files,
  );
  await ensureAgentsMd(projectRoot, capsule, files);
  await ensurePackageJson(projectRoot, capsule, files);
  await ensureGitignore(projectRoot, files);

  if (capsule) {
    const skillActions = await installCapsuleSkills(projectRoot);
    for (const entry of skillActions) {
      files.push(entry);
    }
    const linkActions = await linkCapsuleRuntimeModules(projectRoot);
    for (const entry of linkActions) {
      files.push(entry);
    }
  }

  return files;
}

export interface LinkCapsuleRuntimeModulesOptions {
  /**
   * When true, rewrite existing `@motif/*` symlinks to the selected runtime.
   * Init keeps the default skip-if-exists behavior (`repair` unset/false).
   */
  readonly repair?: boolean;
}

/**
 * Point capsule `node_modules/@motif/*` at the installed runtime's node packages.
 * Does not add `@motif/*` dependencies to package.json (host or capsule).
 * Existing links are skipped unless `options.repair` is true.
 */
export async function linkCapsuleRuntimeModules(
  capsuleRoot: string,
  options: LinkCapsuleRuntimeModulesOptions = {},
): Promise<InitWrittenFile[]> {
  const repair = options.repair === true;
  const files: InitWrittenFile[] = [];
  const runtime = resolveMotifRuntime(capsuleRoot);
  if (runtime === undefined || runtime.manifest === undefined) {
    writeDiagnostic(
      "Skipped capsule @motif links: Motif runtime with a complete manifest was not found. Run scripts/install-motif.sh.",
    );
    return files;
  }

  const nodeRoot = resolveManifestPath(runtime.root, runtime.manifest.nodeRoot);
  const packagesDir = path.join(nodeRoot, "packages");
  if (!existsSync(packagesDir)) {
    writeDiagnostic(
      `Skipped capsule @motif links: runtime packages missing under ${packagesDir}.`,
    );
    return files;
  }

  const scopeDir = path.join(capsuleRoot, "node_modules", "@motif");
  await mkdir(scopeDir, { recursive: true });

  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) {
      continue;
    }
    const packageJsonPath = path.join(packagesDir, entry.name, "package.json");
    if (!existsSync(packageJsonPath)) {
      continue;
    }
    let packageName: string;
    try {
      const raw = JSON.parse(await readFile(packageJsonPath, "utf8")) as {
        name?: unknown;
      };
      if (typeof raw.name !== "string" || !raw.name.startsWith("@motif/")) {
        continue;
      }
      packageName = raw.name.slice("@motif/".length);
    } catch {
      continue;
    }

    const target = path.join(packagesDir, entry.name);
    const linkPath = path.join(scopeDir, packageName);
    const relativePath = path.join("node_modules", "@motif", packageName);
    let replacing = false;

    let existingStat: ReturnType<typeof lstatSync> | undefined;
    try {
      existingStat = lstatSync(linkPath);
    } catch {
      existingStat = undefined;
    }

    if (existingStat !== undefined) {
      if (!repair) {
        files.push({ path: relativePath, action: "skipped" });
        continue;
      }
      if (!existingStat.isSymbolicLink()) {
        writeDiagnostic(
          `Skipped ${relativePath}: exists and is not a symlink (refusing to replace).`,
        );
        files.push({ path: relativePath, action: "skipped" });
        continue;
      }
      try {
        await unlink(linkPath);
        replacing = true;
      } catch (error) {
        writeDiagnostic(
          `Skipped ${relativePath}: ${error instanceof Error ? error.message : String(error)}`,
        );
        continue;
      }
    }

    try {
      await symlink(target, linkPath, "dir");
      files.push({
        path: relativePath,
        action: replacing ? "updated" : "created",
      });
    } catch (error) {
      writeDiagnostic(
        `Skipped ${relativePath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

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