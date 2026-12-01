import path from "node:path";

import { createServer, type InlineConfig, type ViteDevServer } from "vite";

import { loadMotifProject } from "./api.ts";
import { motifPlugin, reactPlugin, resolveGalleryRoot } from "./plugin.ts";

export interface CreateGalleryServerOptions {
  root?: string;
  host?: string;
  port?: number;
}

export interface GalleryServer extends ViteDevServer {
  readonly projectRoot: string;
  readonly galleryUrl: string;
}

function buildGalleryUrl(host: string, port: number): string {
  const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
  return `http://${displayHost}:${port}`;
}

export async function createGalleryServer(
  options: CreateGalleryServerOptions = {},
): Promise<GalleryServer> {
  const project = await loadMotifProject(options.root);
  const galleryConfig = project.config.gallery;
  const host = options.host ?? galleryConfig?.host ?? "127.0.0.1";
  const port = options.port ?? galleryConfig?.port ?? 4178;
  const galleryRoot = resolveGalleryRoot();

  const config: InlineConfig = {
    root: galleryRoot,
    envDir: project.root,
    plugins: [...reactPlugin(), motifPlugin({ root: project.root })],
    server: {
      host,
      port,
      strictPort: false,
    },
    appType: "spa",
    clearScreen: false,
  };

  const server = await createServer(config);
  await server.listen();

  const address = server.httpServer?.address();
  const resolvedPort =
    typeof address === "object" && address !== null
      ? address.port
      : (server.config.server.port ?? port);
  const resolvedHost = server.config.server.host ?? host;
  const hostLabel =
    typeof resolvedHost === "string" ? resolvedHost : String(resolvedHost);
  const galleryUrl = buildGalleryUrl(hostLabel, resolvedPort);

  return Object.assign(server, {
    projectRoot: project.root,
    galleryUrl,
  });
}

export function galleryEntryHtml(): string {
  return path.join(resolveGalleryRoot(), "index.html");
}
