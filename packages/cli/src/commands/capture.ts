import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";
import {
  getDesign,
  type LoadedDesign,
  type MotifProject,
} from "@motif/project";
import { createGalleryServer } from "@motif/vite-plugin";
import puppeteer from "puppeteer-core";

import { discoverChromeExecutable } from "../browser/discover-chrome.ts";
import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { CaptureFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import { parseDesignSelector } from "../resolve-selector.ts";

export interface CaptureResult {
  ok: true;
  designId: string;
  variantId: string;
  path: string;
  absolutePath: string;
  width: number;
  height: number;
  deviceScaleFactor: number;
  hash: string;
  sha256: string;
  executablePath: string;
  galleryUrl?: string;
  sourceUrl: string;
}

const VIEWPORT = {
  width: 1024,
  height: 1024,
  deviceScaleFactor: 1,
} as const;

function requireDesign(project: MotifProject, designId: string): LoadedDesign {
  const design = getDesign(project, designId);
  if (!design) {
    throw new CliError(`Design not found: ${designId}`, ExitCode.DesignDiscovery, {
      designId,
    });
  }
  return design;
}

function relativeOutputPath(projectRoot: string, absolutePath: string): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative.split(path.sep).join("/");
}

function screenshotFileName(designId: string, variantId: string): string {
  const safeDesign = designId.replaceAll("/", "__");
  const safeVariant = variantId.replaceAll("/", "__");
  return `${safeDesign}__${safeVariant}.png`;
}

function urlScreenshotName(url: string): string {
  const hashed = hashContent(url).slice(0, 12);
  return `url__${hashed}.png`;
}

export async function runCapture(
  flags: CaptureFlags,
  options: { emit?: boolean } = {},
): Promise<CaptureResult> {
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());

  const chrome = await discoverChromeExecutable(
    project.config.browser?.executablePath,
  );
  if (!chrome) {
    throw new CliError(
      "Chrome/Chromium not found. Set PUPPETEER_EXECUTABLE_PATH or install Google Chrome.",
      ExitCode.BrowserUnavailable,
    );
  }

  const screenshotsDir = path.join(project.root, ".motif", "screenshots");

  // External Storybook / page capture path.
  if (flags.url !== undefined) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(flags.url);
    } catch {
      throw new CliError(
        `Invalid --url "${flags.url}". Expected an absolute http(s) URL.`,
        ExitCode.Usage,
      );
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
      throw new CliError(
        `Unsupported URL protocol "${parsedUrl.protocol}". Use http: or https:.`,
        ExitCode.Usage,
      );
    }

    const absolutePath = path.join(screenshotsDir, urlScreenshotName(flags.url));
    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;

    try {
      browser = await puppeteer.launch({
        executablePath: chrome.executablePath,
        headless: true,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      });
      const page = await browser.newPage();
      await page.setViewport({
        width: VIEWPORT.width,
        height: VIEWPORT.height,
        deviceScaleFactor: VIEWPORT.deviceScaleFactor,
      });
      await page.goto(flags.url, {
        waitUntil: "networkidle0",
        timeout: 60_000,
      });
      await mkdir(path.dirname(absolutePath), { recursive: true });
      const buffer = await page.screenshot({
        type: "png",
        fullPage: false,
      });
      const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
      await writeFile(absolutePath, data);
      const contentHash = hashContent(data);
      const result: CaptureResult = {
        ok: true,
        designId: "url",
        variantId: hashedLabel(flags.url),
        path: relativeOutputPath(project.root, absolutePath),
        absolutePath,
        width: VIEWPORT.width,
        height: VIEWPORT.height,
        deviceScaleFactor: VIEWPORT.deviceScaleFactor,
        hash: contentHash,
        sha256: contentHash,
        executablePath: chrome.executablePath,
        sourceUrl: flags.url,
      };

      if (emit) {
        if (flags.json) {
          writeJson(result);
        } else {
          writeLine(`Captured URL ${flags.url}`);
          writeLine(`  ${result.path}`);
          writeLine(`  hash: ${result.hash}`);
        }
        writeDiagnostic(`wrote ${result.absolutePath}`);
        writeDiagnostic(`chrome: ${chrome.executablePath} (${chrome.source})`);
      }

      return result;
    } catch (error) {
      if (error instanceof CliError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(`Capture failed: ${message}`, ExitCode.Render, {
        url: flags.url,
      });
    } finally {
      if (browser) {
        await browser.close().catch(() => undefined);
      }
    }
  }

  if (flags.selector === undefined) {
    throw new CliError(
      "capture requires a design/variant selector or --url",
      ExitCode.Usage,
    );
  }

  let designId: string;
  let variantId: string | undefined;
  try {
    const parsed = parseDesignSelector(flags.selector);
    designId = parsed.designId;
    variantId = parsed.variantId;
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(message, ExitCode.Usage);
  }

  if (variantId === undefined) {
    throw new CliError(
      "capture requires a design/variant selector (e.g. hello/Primary)",
      ExitCode.Usage,
    );
  }

  const design = requireDesign(project, designId);
  const variant = design.variants.find((entry) => entry.id === variantId);
  if (!variant) {
    throw new CliError(
      `Variant not found: ${designId}/${variantId}`,
      ExitCode.DesignDiscovery,
      { designId, variantId },
    );
  }

  const absolutePath = path.join(
    screenshotsDir,
    screenshotFileName(designId, variantId),
  );

  const server = await createGalleryServer({
    root: project.root,
    host: "127.0.0.1",
    port: 0,
  });

  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;

  try {
    const renderUrl = `${server.galleryUrl}/render/${encodeURIComponent(designId)}/${encodeURIComponent(variantId)}`;

    browser = await puppeteer.launch({
      executablePath: chrome.executablePath,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();
    await page.setViewport({
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: VIEWPORT.deviceScaleFactor,
    });

    await page.goto(renderUrl, {
      waitUntil: "networkidle0",
      timeout: 60_000,
    });

    await page.waitForFunction(
      () => {
        const ready = document.querySelector('[data-motif-ready="true"]');
        if (ready) {
          return true;
        }
        const img = document.querySelector(
          ".render-surface img.preview-image",
        ) as HTMLImageElement | null;
        return Boolean(img && img.complete && img.naturalWidth > 0);
      },
      { timeout: 30_000 },
    );

    await mkdir(path.dirname(absolutePath), { recursive: true });
    const buffer = await page.screenshot({
      type: "png",
      fullPage: false,
    });
    const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    await writeFile(absolutePath, data);

    const contentHash = hashContent(data);
    const result: CaptureResult = {
      ok: true,
      designId,
      variantId,
      path: relativeOutputPath(project.root, absolutePath),
      absolutePath,
      width: VIEWPORT.width,
      height: VIEWPORT.height,
      deviceScaleFactor: VIEWPORT.deviceScaleFactor,
      hash: contentHash,
      sha256: contentHash,
      executablePath: chrome.executablePath,
      galleryUrl: server.galleryUrl,
      sourceUrl: renderUrl,
    };

    if (emit) {
      if (flags.json) {
        writeJson(result);
      } else {
        writeLine(`Captured ${designId}/${variantId}`);
        writeLine(`  ${result.path}`);
        writeLine(`  hash: ${result.hash}`);
      }
      writeDiagnostic(`wrote ${result.absolutePath}`);
      writeDiagnostic(`chrome: ${chrome.executablePath} (${chrome.source})`);
    }

    return result;
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`Capture failed: ${message}`, ExitCode.Render, {
      designId,
      variantId,
    });
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
    await server.close().catch(() => undefined);
  }
}

function hashedLabel(url: string): string {
  return hashContent(url).slice(0, 12);
}
