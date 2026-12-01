import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createMotifMcpServer, listDesignsViaProject, observeDesign } from "./index.ts";

const srcDir = path.dirname(fileURLToPath(import.meta.url));

describe("@motif/mcp", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("creates an MCP server named motif", () => {
    const server = createMotifMcpServer();
    expect(server).toBeDefined();
    expect(typeof server.connect).toBe("function");
  });

  it("list_designs and observe do not import the CLI command layer", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        schemaVersion: 1,
        jobs: [
          {
            id: "job_1",
            operation: "design.render",
            state: "succeeded",
            receipt: {
              outputs: [{ id: "artwork", sha256: "a".repeat(64), mediaType: "image/png", bytes: 12 }],
            },
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    // list_designs uses @motif/project; may fail without a project — still must not touch CLI.
    await listDesignsViaProject({ root: process.cwd() }).catch(() => undefined);

    const observed = await observeDesign({ kind: "artwork" });
    expect(fetchMock).toHaveBeenCalled();
    const firstCall = fetchMock.mock.calls.at(0) as readonly unknown[] | undefined;
    expect(String(firstCall?.[0])).toMatch(/\/api\/v1\/jobs$/);
    expect(observed.structuredContent).toMatchObject({
      kind: "artwork",
      artifactId: "a".repeat(64),
    });

    for (const name of readdirSync(srcDir)) {
      if (!name.endsWith(".ts") || name.endsWith(".test.ts")) {
        continue;
      }
      const source = readFileSync(path.join(srcDir, name), "utf8");
      expect(source).not.toMatch(/@motif\/cli/);
      expect(source).not.toMatch(/cli\/src\/commands/);
      expect(source).not.toMatch(/from ["']\.\.\/.*commands\//);
    }
  });

  it("observe returns service_unavailable when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      }),
    );
    const observed = await observeDesign({ kind: "contours" });
    expect(observed.isError).toBe(true);
    expect(observed.structuredContent).toMatchObject({
      ok: false,
      code: "service_unavailable",
    });
  });

  it("observe reports observation_not_rendered when no artifact exists", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ schemaVersion: 1, jobs: [] })),
    );
    const observed = await observeDesign({ kind: "evaluation-board" });
    expect(observed.structuredContent).toMatchObject({
      kind: "evaluation-board",
      artifactId: null,
      diagnostics: ["observation_not_rendered"],
    });
  });
});
