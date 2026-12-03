import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  readlinkSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadProject, listBoards, listDesigns } from "@motif/project";
import type { MotifSvgVersion } from "@motif/renderer";

import { discoverChromeExecutable } from "../browser/discover-chrome.ts";
import type { DoctorFlags } from "../parse-argv.ts";
import {
  findProjectRoot,
  findRepoRoot,
  motifSvgPathForRuntime,
  pythonPathForRuntime,
  readProjectRuntimePin,
  resolveManifestPath,
  resolveMotifRuntime,
  resolvePython,
  resolveRuntimePin,
  repoRootFromHere,
  type ResolvedRuntime,
} from "../python-bin.ts";
import { resolveMotifPackageVersions } from "../resolve-motif-versions.ts";
import { writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { linkCapsuleRuntimeModules } from "./init.ts";

export interface DoctorChromeInfo {
  found: boolean;
  executablePath?: string;
  source?: "env" | "config" | "platform";
}

export interface DoctorTypographyInfo {
  fonttools: boolean;
  uharfbuzz: boolean;
  shaping: "available" | "unavailable";
}

export interface DoctorResult {
  ok: boolean;
  nodeVersion: string;
  motifPackageVersions: Record<string, string>;
  projectRoot: string;
  configFound: boolean;
  designsCount: number;
  boardsCount: number;
  chrome: DoctorChromeInfo;
  adapters: readonly string[];
  nativeSvg: MotifSvgVersion;
  motifRuntimeVersion?: string;
  runtimePin?: string;
  runtimeSource?: ResolvedRuntime["source"];
  runtimeRoot?: string;
  /** Present when MOTIF_RUNTIME overrode the project pin / installed path. */
  runtimeOverride?: "MOTIF_RUNTIME";
  pythonPath?: string;
  motifSvgPath?: string;
  warnings: string[];
  typography?: DoctorTypographyInfo;
  error?: string;
}

export async function runDoctor(
  flags: DoctorFlags,
  options: { emit?: boolean } = {},
): Promise<DoctorResult> {
  const emit = options.emit ?? true;
  const startRoot = flags.root ?? process.cwd();

  let projectRoot = startRoot;
  let configFound = false;
  let designsCount = 0;
  let boardsCount = 0;
  let configuredBrowserPath: string | undefined;
  let loadError: string | undefined;

  try {
    const project = await loadProject(startRoot);
    projectRoot = project.root;
    configFound = project.configPath !== undefined;
    designsCount = listDesigns(project).length;
    boardsCount = listBoards(project).length;
    configuredBrowserPath = project.config.browser?.executablePath;
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error);
    const discovered = findProjectRoot(startRoot);
    if (discovered !== undefined) {
      projectRoot = discovered;
      configFound = true;
    }
  }

  const chromeResult = await discoverChromeExecutable(configuredBrowserPath);
  const chrome: DoctorChromeInfo = chromeResult
    ? {
        found: true,
        executablePath: chromeResult.executablePath,
        source: chromeResult.source,
      }
    : { found: false };

  const { listRegisteredAdapters, motifSvgVersion } =
    await loadRendererDoctorProbe();
  const nativeSvg = motifSvgVersion();
  const runtime = resolveMotifRuntime(projectRoot, {
    cliModuleDir: path.dirname(fileURLToPath(import.meta.url)),
  });
  const typography = await probeTypography(runtime);

  const warnings: string[] = [];
  const runtimePin = resolveRuntimePin(projectRoot);
  let motifRuntimeVersion: string | undefined;
  let pythonPath: string | undefined;
  let motifSvgPath: string | undefined;

  if (runtime === undefined) {
    warnings.push(
      "Motif runtime: not found (set MOTIF_RUNTIME or install ~/.local/share/motif/versions/<pin>/)",
    );
  } else {
    motifRuntimeVersion = runtime.version;
    pythonPath = resolvePython(runtime);
    motifSvgPath = motifSvgPathForRuntime(runtime);
    if (motifSvgPath === undefined) {
      if (nativeSvg.available && nativeSvg.resvg !== undefined) {
        motifSvgPath = nativeSvg.resvg;
      } else {
        warnings.push("motif-svg: path unavailable (runtime manifest and native module missing).");
      }
    }
    if (runtime.runtimeOverride === "MOTIF_RUNTIME") {
      warnings.push(
        `Runtime override: MOTIF_RUNTIME=${runtime.root} (project pin ${runtimePin})`,
      );
    }

    if (flags.repairLinks === true && isCapsuleProject(projectRoot)) {
      await linkCapsuleRuntimeModules(projectRoot, { repair: true });
    }
    warnings.push(...inspectCapsuleRuntimeLinks(projectRoot, runtime));
  }

  if (!configFound) {
    warnings.push(`Project config not found under ${projectRoot}.`);
  }
  if (loadError !== undefined) {
    warnings.push(loadError);
  }

  const ok = configFound && loadError === undefined;
  const result: DoctorResult = {
    ok,
    nodeVersion: process.version,
    motifPackageVersions: resolveMotifPackageVersions(),
    projectRoot,
    configFound,
    designsCount,
    boardsCount,
    chrome,
    adapters: listRegisteredAdapters(),
    nativeSvg,
    warnings,
    runtimePin,
    ...(motifRuntimeVersion !== undefined
      ? { motifRuntimeVersion }
      : {}),
    ...(runtime !== undefined ? { runtimeSource: runtime.source } : {}),
    ...(runtime !== undefined ? { runtimeRoot: runtime.root } : {}),
    ...(runtime?.runtimeOverride !== undefined
      ? { runtimeOverride: runtime.runtimeOverride }
      : {}),
    ...(pythonPath !== undefined ? { pythonPath } : {}),
    ...(motifSvgPath !== undefined ? { motifSvgPath } : {}),
    ...(typography !== undefined ? { typography } : {}),
    ...(loadError !== undefined ? { error: loadError } : {}),
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Node: ${result.nodeVersion}`);
      const versionEntries = Object.entries(result.motifPackageVersions);
      if (versionEntries.length > 0) {
        writeLine("Motif packages:");
        for (const [name, version] of versionEntries) {
          writeLine(`  ${name}@${version}`);
        }
      }
      writeLine(`Project: ${result.projectRoot}`);
      if (result.runtimePin !== undefined) {
        writeLine(`Runtime pin: ${result.runtimePin}`);
      }
      if (result.motifRuntimeVersion !== undefined) {
        writeLine(`Runtime: ${result.motifRuntimeVersion}`);
      }
      if (result.runtimeSource !== undefined) {
        writeLine(`Runtime source: ${result.runtimeSource}`);
      }
      if (result.runtimeRoot !== undefined) {
        writeLine(`Runtime root: ${result.runtimeRoot}`);
      }
      if (result.runtimeOverride !== undefined) {
        writeLine(`Runtime override: ${result.runtimeOverride}`);
      }
      if (result.pythonPath !== undefined) {
        writeLine(`Python: ${result.pythonPath}`);
      }
      if (result.motifSvgPath !== undefined) {
        writeLine(`motif-svg: ${result.motifSvgPath}`);
      }
      writeLine(`Config: ${result.configFound ? "found" : "missing"}`);
      writeLine(`Designs: ${result.designsCount}`);
      writeLine(`Boards: ${result.boardsCount}`);
      if (result.chrome.found) {
        writeLine(
          `Chrome: ${result.chrome.executablePath} (${result.chrome.source})`,
        );
      } else {
        writeLine("Chrome: not found");
      }
      writeLine(`Adapters: ${result.adapters.join(", ")}`);
      if (result.nativeSvg.available && result.nativeSvg.resvg !== undefined) {
        writeLine(`motif-svg (native module): ${result.nativeSvg.resvg}`);
      } else {
        writeLine("motif-svg (native module): unavailable");
      }
      if (result.typography !== undefined) {
        writeLine(
          `Typography: fonttools=${result.typography.fonttools} shaping=${result.typography.shaping}`,
        );
      }
      writeLine(`Status: ${result.ok ? "ok" : "issues detected"}`);
      if (result.error !== undefined) {
        writeLine(`Error: ${result.error}`);
      }
      for (const warning of result.warnings) {
        writeDiagnostic(`Warning: ${warning}`);
      }
    }
  }

  return result;
}

async function loadRendererDoctorProbe(): Promise<{
  listRegisteredAdapters: () => readonly string[];
  motifSvgVersion: () => MotifSvgVersion;
}> {
  // Resolve the package entry, then load siblings. `package.json` is not an
  // exported subpath, so a packed install rejects require.resolve of it.
  const entryPath = fileURLToPath(import.meta.resolve("@motif/renderer"));
  const srcDir = path.dirname(entryPath);
  const toModuleUrl = (name: string) =>
    pathToFileURL(path.join(srcDir, name)).href;
  const [adapters, motifSvg] = await Promise.all([
    import(toModuleUrl("adapters.ts")),
    import(toModuleUrl("motif-svg.ts")),
  ]);
  return {
    listRegisteredAdapters: adapters.listRegisteredAdapters as () => readonly string[],
    motifSvgVersion: motifSvg.motifSvgVersion as () => MotifSvgVersion,
  };
}

function isCapsuleProject(projectRoot: string): boolean {
  return readProjectRuntimePin(projectRoot) !== undefined;
}

/**
 * Compare capsule `node_modules/@motif/*` symlink targets to the selected
 * runtime `node/packages/*`. Stale or missing links become warnings that name
 * the package. Integrated projects without a capsule pin are skipped.
 */
function inspectCapsuleRuntimeLinks(
  projectRoot: string,
  runtime: ResolvedRuntime,
): string[] {
  if (!isCapsuleProject(projectRoot)) {
    return [];
  }
  if (runtime.manifest === undefined) {
    return [
      "Capsule @motif links: selected runtime has no complete manifest; cannot verify node_modules/@motif/*.",
    ];
  }

  const nodeRoot = resolveManifestPath(runtime.root, runtime.manifest.nodeRoot);
  const packagesDir = path.join(nodeRoot, "packages");
  if (!existsSync(packagesDir)) {
    return [
      `Capsule @motif links: runtime packages missing under ${packagesDir}.`,
    ];
  }

  const warnings: string[] = [];
  const scopeDir = path.join(projectRoot, "node_modules", "@motif");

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
      const raw = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
        name?: unknown;
      };
      if (typeof raw.name !== "string" || !raw.name.startsWith("@motif/")) {
        continue;
      }
      packageName = raw.name.slice("@motif/".length);
    } catch {
      continue;
    }

    const expectedTarget = path.resolve(packagesDir, entry.name);
    const linkPath = path.join(scopeDir, packageName);

    let stat;
    try {
      stat = lstatSync(linkPath);
    } catch {
      warnings.push(
        `Capsule @motif link missing: @motif/${packageName} (expected → ${expectedTarget})`,
      );
      continue;
    }
    if (!stat.isSymbolicLink()) {
      warnings.push(
        `Capsule @motif link stale: @motif/${packageName} (not a symlink to the selected runtime)`,
      );
      continue;
    }

    let actualTarget: string;
    try {
      const raw = readlinkSync(linkPath);
      actualTarget = path.resolve(path.dirname(linkPath), raw);
    } catch {
      warnings.push(`Capsule @motif link unreadable: @motif/${packageName}`);
      continue;
    }

    if (actualTarget !== expectedTarget) {
      warnings.push(
        `Capsule @motif link stale: @motif/${packageName} → ${actualTarget} (expected ${expectedTarget})`,
      );
    }
  }

  return warnings;
}

async function probeTypography(
  runtime: ResolvedRuntime | undefined,
): Promise<DoctorTypographyInfo | undefined> {
  const repoRoot =
    runtime?.root ??
    findRepoRoot(process.cwd()) ??
    repoRootFromHere();
  if (repoRoot === undefined) {
    return undefined;
  }
  const pythonDir = path.join(repoRoot, "python");
  const interpreter =
    runtime !== undefined ? resolvePython(runtime) : resolvePython(repoRoot);
  const pythonPath =
    runtime !== undefined
      ? pythonPathForRuntime(runtime)
      : (() => {
          const existingPythonPath = process.env.PYTHONPATH;
          if (existingPythonPath === undefined || existingPythonPath.length === 0) {
            return pythonDir;
          }
          return `${pythonDir}${path.delimiter}${existingPythonPath}`;
        })();

  const script =
    "import json\n" +
    "try:\n" +
    " from motif_server.typography import shaping_probe\n" +
    " print(json.dumps(shaping_probe()))\n" +
    "except Exception as exc:\n" +
    " ft=False\n" +
    " try:\n" +
    "  import fontTools  # noqa: F401\n" +
    "  ft=True\n" +
    " except Exception:\n" +
    "  pass\n" +
    " uh=False\n" +
    " try:\n" +
    "  import uharfbuzz  # noqa: F401\n" +
    "  uh=True\n" +
    " except Exception:\n" +
    "  pass\n" +
    " print(json.dumps({'fonttools':ft,'uharfbuzz':uh,'shaping':'available' if uh else 'unavailable'}))\n";

  return new Promise((resolve) => {
    const child = spawn(interpreter, ["-c", script], {
      cwd: pythonDir,
      env: {
        ...process.env,
        PYTHONPATH: pythonPath,
        PYTHONDONTWRITEBYTECODE: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdout += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    });
    child.on("error", () => {
      resolve(undefined);
    });
    child.on("close", (code) => {
      if (code !== 0) {
        resolve(undefined);
        return;
      }
      try {
        const parsed = JSON.parse(stdout.trim()) as DoctorTypographyInfo;
        if (
          typeof parsed.fonttools === "boolean" &&
          typeof parsed.uharfbuzz === "boolean" &&
          (parsed.shaping === "available" || parsed.shaping === "unavailable")
        ) {
          resolve(parsed);
          return;
        }
      } catch {
        // ignore malformed probe output
      }
      resolve(undefined);
    });
  });
}
