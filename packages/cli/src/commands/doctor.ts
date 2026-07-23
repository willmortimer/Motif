import { loadProject, listBoards, listDesigns } from "@motif/project";
import { listRegisteredAdapters } from "@motif/renderer";

import { discoverChromeExecutable } from "../browser/discover-chrome.ts";
import type { DoctorFlags } from "../parse-argv.ts";
import { resolveMotifPackageVersions } from "../resolve-motif-versions.ts";
import { writeJson, writeLine } from "../protocol.ts";

export interface DoctorChromeInfo {
  found: boolean;
  executablePath?: string;
  source?: "env" | "config" | "platform";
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
      writeLine(`Status: ${result.ok ? "ok" : "issues detected"}`);
      if (result.error !== undefined) {
        writeLine(`Error: ${result.error}`);
      }
    }
  }

  return result;
}
