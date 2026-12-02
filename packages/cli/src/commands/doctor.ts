import { spawn } from "node:child_process";
import path from "node:path";

import { loadProject, listBoards, listDesigns } from "@motif/project";
import {
  listRegisteredAdapters,
  motifSvgVersion,
  type MotifSvgVersion,
} from "@motif/renderer";

import { discoverChromeExecutable } from "../browser/discover-chrome.ts";
import type { DoctorFlags } from "../parse-argv.ts";
import {
  findRepoRoot,
  resolveMotifRuntime,
  resolvePython,
  repoRootFromHere,
} from "../python-bin.ts";
import { resolveMotifPackageVersions } from "../resolve-motif-versions.ts";
import { writeDiagnostic, writeJson, writeLine } from "../protocol.ts";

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
  }

  const chromeResult = await discoverChromeExecutable(configuredBrowserPath);
  const chrome: DoctorChromeInfo = chromeResult
    ? {
        found: true,
        executablePath: chromeResult.executablePath,
        source: chromeResult.source,
      }
    : { found: false };

  const nativeSvg = motifSvgVersion();
  const typography = await probeTypography();

  const warnings: string[] = [];
  const runtime = resolveMotifRuntime(startRoot);
  let motifRuntimeVersion: string | undefined;
  let pythonPath: string | undefined;
  let motifSvgPath: string | undefined;

  if (runtime === undefined) {
    warnings.push(
      "Motif runtime: not found (set MOTIF_RUNTIME or install ~/.local/share/motif/versions/<pin>/)",
    );
  } else {
    motifRuntimeVersion = runtime.version;
    pythonPath = resolvePython(runtime.root);
    if (runtime.manifest !== undefined) {
      motifSvgPath = path.isAbsolute(runtime.manifest.motifSvg)
        ? runtime.manifest.motifSvg
        : path.join(runtime.root, runtime.manifest.motifSvg);
    } else if (nativeSvg.available && nativeSvg.resvg !== undefined) {
      motifSvgPath = nativeSvg.resvg;
    } else {
      warnings.push("motif-svg: path unavailable (runtime manifest and native module missing).");
    }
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
    ...(motifRuntimeVersion !== undefined
      ? { motifRuntimeVersion }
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
      if (result.motifRuntimeVersion !== undefined) {
        writeLine(`Runtime: ${result.motifRuntimeVersion}`);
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
        writeLine(`motif-svg: ${result.nativeSvg.resvg}`);
      } else {
        writeLine("motif-svg: unavailable");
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

async function probeTypography(): Promise<DoctorTypographyInfo | undefined> {
  const repoRoot = findRepoRoot(process.cwd()) ?? repoRootFromHere();
  if (repoRoot === undefined) {
    return undefined;
  }
  const pythonDir = path.join(repoRoot, "python");
  const interpreter = resolvePython(repoRoot);
  const existingPythonPath = process.env.PYTHONPATH;
  const pythonPath =
    existingPythonPath === undefined || existingPythonPath.length === 0
      ? pythonDir
      : `${pythonDir}${path.delimiter}${existingPythonPath}`;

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
