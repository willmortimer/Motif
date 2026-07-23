import { createRequire } from "node:module";
import path from "node:path";

import type { Plugin } from "vite";

import { loadMotifProject } from "./api.ts";
import { createMotifApiMiddleware } from "./middleware.ts";

const require = createRequire(import.meta.url);

export interface MotifPluginOptions {
  root?: string;
}

export function resolveGalleryRoot(): string {
  return path.dirname(require.resolve("@motif/gallery/package.json"));
}

export function motifPlugin(options: MotifPluginOptions = {}): Plugin {
  let projectRoot = options.root ?? process.cwd();
  let projectPromise:
    | Promise<Awaited<ReturnType<typeof loadMotifProject>>>
    | undefined;
  let devServer: import("vite").ViteDevServer | undefined;

  const getProject = async () => {
    if (!projectPromise) {
      projectPromise = loadMotifProject(projectRoot);
    }
    return projectPromise;
  };

  const invalidateProject = () => {
    projectPromise = undefined;
    devServer?.ws.send({
      type: "custom",
      event: "motif:designs-changed",
      data: {},
    });
  };

  return {
    name: "motif",
    configureServer(server) {
      devServer = server;
      devServer.middlewares.use(
        createMotifApiMiddleware({
          getProject,
          invalidate: invalidateProject,
        }),
      );

      const watchPaths = projectRoot
        ? [path.resolve(projectRoot)]
        : [process.cwd()];

      for (const watchPath of watchPaths) {
        devServer.watcher.add(watchPath);
      }

      devServer.watcher.on("change", (file) => {
        if (
          file.includes(`${path.sep}designs${path.sep}`) ||
          file.includes(".design.") ||
          file.includes(".board.") ||
          file.endsWith("motif.config.ts")
        ) {
          invalidateProject();
        }
      });
    },
    configResolved(config) {
      if (!options.root && typeof config.envDir === "string") {
        projectRoot = config.envDir;
      }
    },
    async config() {
      let aliases: Record<string, string> = {};
      try {
        const project = await getProject();
        aliases = { ...(project.config.hostIntegration?.aliases ?? {}) };
      } catch {
        aliases = {};
      }
      return {
        root: resolveGalleryRoot(),
        envDir: projectRoot,
        ...(Object.keys(aliases).length > 0
          ? { resolve: { alias: aliases } }
          : {}),
      };
    },
  };
}

export function preactPlugin(): Plugin {
  return {
    name: "motif-preact",
    config() {
      return {
        esbuild: {
          jsx: "automatic",
          jsxImportSource: "preact",
        },
        resolve: {
          alias: {
            react: "preact/compat",
            "react-dom": "preact/compat",
          },
        },
      };
    },
  };
}
