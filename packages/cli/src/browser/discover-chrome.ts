import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const ENV_EXECUTABLE = "PUPPETEER_EXECUTABLE_PATH";

const MAC_CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
] as const;

const LINUX_CANDIDATES = [
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "/usr/bin/microsoft-edge",
  "/usr/bin/brave-browser",
] as const;

const WINDOWS_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
] as const;

async function isExecutable(candidate: string): Promise<boolean> {
  try {
    await access(candidate);
    return true;
  } catch {
    return false;
  }
}

function platformCandidates(): readonly string[] {
  switch (os.platform()) {
    case "darwin":
      return MAC_CANDIDATES;
    case "linux":
      return LINUX_CANDIDATES;
    case "win32":
      return WINDOWS_CANDIDATES;
    default:
      return [];
  }
}

export interface ChromeDiscoveryResult {
  executablePath: string;
  source: "env" | "config" | "platform";
}

/**
 * Locate a Chrome/Chromium binary for puppeteer-core.
 * Order: PUPPETEER_EXECUTABLE_PATH → explicit config path → common platform paths.
 */
export async function discoverChromeExecutable(
  configuredPath?: string,
): Promise<ChromeDiscoveryResult | undefined> {
  const fromEnv = process.env[ENV_EXECUTABLE];
  if (fromEnv && fromEnv.trim().length > 0) {
    const resolved = path.resolve(fromEnv.trim());
    if (await isExecutable(resolved)) {
      return { executablePath: resolved, source: "env" };
    }
  }

  if (configuredPath && configuredPath.trim().length > 0) {
    const resolved = path.resolve(configuredPath.trim());
    if (await isExecutable(resolved)) {
      return { executablePath: resolved, source: "config" };
    }
  }

  for (const candidate of platformCandidates()) {
    if (await isExecutable(candidate)) {
      return { executablePath: candidate, source: "platform" };
    }
  }

  return undefined;
}

export { ENV_EXECUTABLE as PUPPETEER_EXECUTABLE_ENV };
