import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { fetchDesignsForRoot } from "./api.ts";
import { motifHostPlugin } from "./host-plugin.ts";
import { createMotifApiMiddleware } from "./middleware.ts";
import { createGalleryServer } from "./server.ts";

describe("motifHostPlugin", () => {
  it("exposes a Vite plugin named motif-host", () => {
    const plugin = motifHostPlugin({ root: fixtureRoot });
    expect(plugin.name).toBe("motif-host");
    expect(typeof plugin.configureServer).toBe("function");
  });
});

const fixtureRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../project/fixtures/basic",
);

async function requestMiddleware(
  middleware: ReturnType<typeof createMotifApiMiddleware>,
  url: string,
): Promise<{ status: number; body: string; contentType?: string }> {
  const headers: Record<string, string | string[]> = {};
  const chunks: Buffer[] = [];
  let status = 200;

  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    end(body: string) {
      status = res.statusCode;
      chunks.push(Buffer.from(body));
    },
  } as unknown as import("node:http").ServerResponse;

  await new Promise<void>((resolve) => {
    middleware(
      { method: "GET", url } as import("node:http").IncomingMessage,
      Object.assign(res, {
        end(body: string) {
          status = res.statusCode;
          chunks.push(Buffer.from(body));
          resolve();
        },
      }),
      () => resolve(),
    );
  });

  const contentType = headers["content-type"];
  return {
    status,
    body: Buffer.concat(chunks).toString("utf8"),
    ...(typeof contentType === "string" ? { contentType } : {}),
  };
}

describe("fetchDesignsForRoot", () => {
  it("returns hello and icon from the basic fixture", async () => {
    const response = await fetchDesignsForRoot(fixtureRoot);

    expect(response.projectRoot).toBe(fixtureRoot);
    expect(response.designs.map((design) => design.id)).toEqual([
      "hello",
      "icon",
    ]);

    const hello = response.designs.find((design) => design.id === "hello");
    expect(hello?.variants.map((variant) => variant.id).sort()).toEqual([
      "ColorStudy/color-#111111",
      "ColorStudy/color-#222222",
      "Primary",
      "muted",
    ]);
    expect(hello?.canvas).toEqual({ width: 100, height: 100 });

    const primary = hello?.variants.find((variant) => variant.id === "Primary");
    expect(primary?.status).toBe("featured");
    expect(primary?.tags).toEqual(["hero", "brand"]);
  });
});

describe("createMotifApiMiddleware", () => {
  it("serves designs JSON", async () => {
    const middleware = createMotifApiMiddleware({
      getProject: async () =>
        import("@motif/project").then(({ loadProject }) =>
          loadProject(fixtureRoot),
        ),
      invalidate: () => {},
    });

    const response = await requestMiddleware(middleware, "/api/designs");
    const payload = JSON.parse(response.body);
    expect(payload.designs.map((design: { id: string }) => design.id)).toEqual([
      "hello",
      "icon",
    ]);
  });

  it("serves rendered variant SVG", async () => {
    const middleware = createMotifApiMiddleware({
      getProject: async () =>
        import("@motif/project").then(({ loadProject }) =>
          loadProject(fixtureRoot),
        ),
      invalidate: () => {},
    });

    const response = await requestMiddleware(
      middleware,
      "/api/render/hello/Primary.svg",
    );
    expect(response.status).toBe(200);
    expect(response.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(response.body).toContain("<svg");
  });

  it("serves brand-theme board SVG", async () => {
    const middleware = createMotifApiMiddleware({
      getProject: async () =>
        import("@motif/project").then(({ loadProject }) =>
          loadProject(fixtureRoot),
        ),
      invalidate: () => {},
    });

    const response = await requestMiddleware(
      middleware,
      "/api/board/brand-theme.svg?design=hello",
    );
    expect(response.status).toBe(200);
    expect(response.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(response.body).toContain("<svg");
  });

  it("serves project board SVG", async () => {
    const middleware = createMotifApiMiddleware({
      getProject: async () =>
        import("@motif/project").then(({ loadProject }) =>
          loadProject(fixtureRoot),
        ),
      invalidate: () => {},
    });

    const response = await requestMiddleware(middleware, "/api/board/theme.svg");
    expect(response.status).toBe(200);
    expect(response.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(response.body).toContain("<svg");
  });

  it("returns 400 when brand-theme is missing design query", async () => {
    const middleware = createMotifApiMiddleware({
      getProject: async () =>
        import("@motif/project").then(({ loadProject }) =>
          loadProject(fixtureRoot),
        ),
      invalidate: () => {},
    });

    const response = await requestMiddleware(
      middleware,
      "/api/board/brand-theme.svg",
    );
    expect(response.status).toBe(400);
    expect(JSON.parse(response.body).error).toContain("requires");
  });
});

describe("createGalleryServer", () => {
  it(
    "resolves with a gallery URL for the fixture root",
    async () => {
    const server = await createGalleryServer({
      root: fixtureRoot,
      host: "127.0.0.1",
      port: 0,
    });

    try {
      expect(server.projectRoot).toBe(fixtureRoot);
      expect(server.galleryUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

      const response = await fetch(`${server.galleryUrl}/api/designs`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { designs: Array<{ id: string }> };
      expect(body.designs.map((design) => design.id)).toEqual(["hello", "icon"]);

      const boardResponse = await fetch(
        `${server.galleryUrl}/api/board/contact-sheet.svg?design=hello`,
      );
      expect(boardResponse.status).toBe(200);
      expect(boardResponse.headers.get("content-type")).toBe(
        "image/svg+xml; charset=utf-8",
      );
    } finally {
      await server.close();
    }
  },
    60_000,
  );
});
