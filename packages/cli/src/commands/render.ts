import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";
import {
  encodePngToFormat,
  optimizeSvg,
  rasterizeSvgToPng,
  renderDesign,
  type RenderDesignResult,
} from "@motif/renderer";

import { ExitCode } from "../exit-codes.ts";
import { loadProjectCli } from "../load-project-cli.ts";
import type { RenderFlags, RenderFormat } from "../parse-argv.ts";
import { CliError, writeDiagnostic, writeJson, writeLine } from "../protocol.ts";
import {
  createRenderCacheContext,
  makeLoadedVariantCacheKey,
  readMetaDimension,
  type RenderCacheStatus,
} from "../render-cache.ts";
import { requireRenderedSvg } from "../require-rendered-svg.ts";
import { requireSingleSelectorMatch } from "../resolve-selector.ts";
import { runServiceRender } from "./render-service.ts";

export type { RenderCacheStatus };

export interface RenderArtifactResult {
  format: RenderFormat;
  path: string;
  absolutePath: string;
  width: number;
  height: number;
  hash: string;
  sha256: string;
}

export interface RenderResult {
  ok: true;
  designId: string;
  variantId?: string;
  cache: RenderCacheStatus;
  seed?: number;
  time?: number;
  frame?: number;
  artifacts: RenderArtifactResult[];
}

function relativeOutputPath(
  projectRoot: string,
  absolutePath: string,
): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return absolutePath;
  }
  return relative.split(path.sep).join("/");
}

async function writeArtifact(
  absolutePath: string,
  data: string | Uint8Array,
): Promise<void> {
  await mkdir(path.dirname(absolutePath), { recursive: true });
  if (typeof data === "string") {
    await writeFile(absolutePath, data, "utf8");
    return;
  }
  await writeFile(absolutePath, data);
}

function artifactHash(data: string | Uint8Array): string {
  return hashContent(data);
}

export async function runRender(
  flags: RenderFlags,
  options: { emit?: boolean } = {},
): Promise<RenderResult> {
  if (flags.service === true) {
    return runServiceRender(flags, options);
  }
  const emit = options.emit ?? true;
  const project = await loadProjectCli(flags.root ?? process.cwd());
  const match = requireSingleSelectorMatch(project, flags.selector);
  const { design, variant, designId, variantId } = match;

  const cacheCtx = await createRenderCacheContext(project, design);

  const outputRoot = flags.out
    ? path.resolve(flags.out)
    : project.outputDir;
  const pixelRatio = design.definition.canvas.pixelRatio ?? 1;
  const artifacts: RenderArtifactResult[] = [];
  let cacheStatus: RenderCacheStatus = "hit";

  let rendered: RenderDesignResult | undefined;
  let pngRaster: ReturnType<typeof rasterizeSvgToPng> | undefined;

  const ensureRendered = (): RenderDesignResult => {
    if (rendered) {
      return rendered;
    }
    try {
      rendered = renderDesign({
        design: design.definition,
        ...(variant.args !== undefined ? { variantArgs: variant.args } : {}),
        request: {
          designId,
          variantId,
          ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
          ...(variant.time !== undefined ? { time: variant.time } : {}),
          ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
        },
      });
      return rendered;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(message, ExitCode.Render, {
        designId,
        variantId,
      });
    }
  };

  for (const format of flags.formats) {
    const fileName = `${variantId}.${format}`;
    const absolutePath = path.join(outputRoot, designId, fileName);
    const cacheKey = makeLoadedVariantCacheKey(
      cacheCtx,
      design,
      variant,
      format,
      { optimize: flags.optimize },
    );

    try {
      const hit = await cacheCtx.cache.get(cacheKey);
      const width = hit ? readMetaDimension(hit.meta, "width") : undefined;
      const height = hit ? readMetaDimension(hit.meta, "height") : undefined;
      if (hit && width !== undefined && height !== undefined) {
        await writeArtifact(absolutePath, hit.bytes);
        artifacts.push({
          format,
          path: relativeOutputPath(project.root, absolutePath),
          absolutePath,
          width,
          height,
          hash: hit.hash,
          sha256: hit.hash,
        });
        continue;
      }

      cacheStatus = "miss";
      const current = ensureRendered();

      // Raster adapters (canvas-2d) already emit PNG bytes — skip SVG require.
      if (
        current.raster !== undefined &&
        current.svg === undefined &&
        (format === "png" ||
          format === "webp" ||
          format === "jpeg" ||
          format === "avif")
      ) {
        const rasterPng = current.raster;
        if (format === "png") {
          await writeArtifact(absolutePath, rasterPng);
          const contentHash = artifactHash(rasterPng);
          await cacheCtx.cache.set(cacheKey, rasterPng, {
            format,
            width: current.artifact.width,
            height: current.artifact.height,
            designId,
            variantId,
          });
          artifacts.push({
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: current.artifact.width,
            height: current.artifact.height,
            hash: contentHash,
            sha256: contentHash,
          });
          continue;
        }

        const encoded = await encodePngToFormat(rasterPng, format);
        await writeArtifact(absolutePath, encoded.data);
        const contentHash = artifactHash(encoded.data);
        await cacheCtx.cache.set(cacheKey, encoded.data, {
          format,
          width: encoded.width,
          height: encoded.height,
          designId,
          variantId,
        });
        artifacts.push({
          format,
          path: relativeOutputPath(project.root, absolutePath),
          absolutePath,
          width: encoded.width,
          height: encoded.height,
          hash: contentHash,
          sha256: contentHash,
        });
        continue;
      }

      const rawSvg = requireRenderedSvg(current, { designId, variantId });
      const svg = flags.optimize
        ? optimizeSvg(rawSvg, { mode: "production" })
        : rawSvg;

      switch (format) {
        case "svg": {
          await writeArtifact(absolutePath, svg);
          const contentHash = artifactHash(svg);
          await cacheCtx.cache.set(cacheKey, svg, {
            format,
            width: current.artifact.width,
            height: current.artifact.height,
            designId,
            variantId,
          });
          artifacts.push({
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: current.artifact.width,
            height: current.artifact.height,
            hash: contentHash,
            sha256: contentHash,
          });
          break;
        }
        case "png":
        case "webp":
        case "jpeg":
        case "avif": {
          pngRaster ??= rasterizeSvgToPng(svg, { pixelRatio });
          if (format === "png") {
            await writeArtifact(absolutePath, pngRaster.data);
            const contentHash = artifactHash(pngRaster.data);
            await cacheCtx.cache.set(cacheKey, pngRaster.data, {
              format,
              width: pngRaster.width,
              height: pngRaster.height,
              designId,
              variantId,
            });
            artifacts.push({
              format,
              path: relativeOutputPath(project.root, absolutePath),
              absolutePath,
              width: pngRaster.width,
              height: pngRaster.height,
              hash: contentHash,
              sha256: contentHash,
            });
            break;
          }

          const encoded = await encodePngToFormat(pngRaster.data, format);
          await writeArtifact(absolutePath, encoded.data);
          const contentHash = artifactHash(encoded.data);
          await cacheCtx.cache.set(cacheKey, encoded.data, {
            format,
            width: encoded.width,
            height: encoded.height,
            designId,
            variantId,
          });
          artifacts.push({
            format,
            path: relativeOutputPath(project.root, absolutePath),
            absolutePath,
            width: encoded.width,
            height: encoded.height,
            hash: contentHash,
            sha256: contentHash,
          });
          break;
        }
        default: {
          const _exhaustive: never = format;
          throw new CliError(
            `Unsupported format: ${_exhaustive}`,
            ExitCode.Usage,
          );
        }
      }
    } catch (error) {
      if (error instanceof CliError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      throw new CliError(
        `Failed to write render output: ${message}`,
        ExitCode.Render,
        { designId, variantId, path: absolutePath, format },
      );
    }
  }

  const result: RenderResult = {
    ok: true,
    designId,
    variantId,
    cache: cacheStatus,
    artifacts,
    ...(variant.seed !== undefined ? { seed: variant.seed } : {}),
    ...(variant.time !== undefined ? { time: variant.time } : {}),
    ...(variant.frame !== undefined ? { frame: variant.frame } : {}),
  };

  if (emit) {
    if (flags.json) {
      writeJson(result);
    } else {
      writeLine(`Rendered ${designId}/${variantId} (cache ${cacheStatus})`);
      for (const artifact of artifacts) {
        writeLine(`  ${artifact.format}: ${artifact.path}`);
        writeLine(`    hash: ${artifact.hash}`);
      }
    }

    for (const artifact of artifacts) {
      writeDiagnostic(`wrote ${artifact.absolutePath}`);
    }
  }

  return result;
}
