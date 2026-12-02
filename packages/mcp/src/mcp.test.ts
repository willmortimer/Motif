import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  compareArtifacts,
  createMotifMcpServer,
  listDesignsViaProject,
  listMotifMcpToolNames,
  observeDesign,
  reconstructViaService,
} from "./index.ts";

const srcDir = path.dirname(fileURLToPath(import.meta.url));
const packageJsonPath = path.join(srcDir, "..", "package.json");
const PNG_BYTES = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
]);
const ARTIFACT_SHA = "a".repeat(64);
const REVISION = "b".repeat(64);

const ADOPTION_TOOL_NAMES = [
  "observe_by_selector",
  "compare_artifacts",
  "reference_pack",
  "discover_summary",
  "segment_fit",
  "optical_measure",
  "optical_study",
] as const;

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

  it("keeps @modelcontextprotocol/sdk at ^1.12.1", () => {
    const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      dependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.["@modelcontextprotocol/sdk"]).toBe("^1.12.1");
  });

  it("lists adoption tools including observe, compare, references, discover, and studies", () => {
    const names = listMotifMcpToolNames();
    for (const name of ADOPTION_TOOL_NAMES) {
      expect(names).toContain(name);
    }
    expect(names).toContain("observe");
    expect(names).not.toContain("construct_geometry");
  });

  it("rejects compare_artifacts pixel/rgba input before any HTTP request", async () => {
    const fetchMock = vi.fn(async () => {
      throw new Error("compare must not fetch when pixels/rgba are present");
    });
    vi.stubGlobal("fetch", fetchMock);

    const withPixels = await compareArtifacts({
      leftArtifactId: ARTIFACT_SHA,
      rightArtifactId: "c".repeat(64),
      pixels: [[[0, 0, 0, 255]]],
    });
    expect(withPixels.isError).toBe(true);
    expect(withPixels.structuredContent).toMatchObject({
      ok: false,
      code: "http_error",
    });
    expect(String(withPixels.structuredContent?.error ?? "")).toMatch(
      /pixel|rgba|raster/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();

    const withRgba = await compareArtifacts({
      leftArtifactId: ARTIFACT_SHA,
      rightArtifactId: "c".repeat(64),
      rgba: [[[255, 0, 0, 255]]],
    });
    expect(withRgba.isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("list_designs and observe do not import the CLI command layer", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/jobs")) {
        return Response.json({
          schemaVersion: 1,
          jobs: [
            {
              id: "job_1",
              operation: "design.render",
              state: "succeeded",
              receipt: {
                diagnostics: [`revisionHash ${REVISION}`],
                outputs: [
                  {
                    id: "out-png-aaaaaaaa",
                    sha256: ARTIFACT_SHA,
                    mediaType: "image/png",
                    bytes: PNG_BYTES.byteLength,
                  },
                ],
              },
            },
          ],
        });
      }
      if (url.includes(`/api/v1/artifacts/${ARTIFACT_SHA}`)) {
        return new Response(PNG_BYTES, {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    await listDesignsViaProject({ root: process.cwd() }).catch(() => undefined);

    const observed = await observeDesign({
      kind: "artwork",
      revision: REVISION,
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(observed.structuredContent).toMatchObject({
      kind: "artwork",
      artifactId: ARTIFACT_SHA,
      revision: REVISION,
    });
    expect(
      observed.content.some(
        (part) => part.type === "image" && "data" in part,
      ),
    ).toBe(true);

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

  it("observe includes an artifact id for a revision kind", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/v1/jobs")) {
          return Response.json({
            schemaVersion: 1,
            jobs: [
              {
                id: "job_obs",
                operation: "design.render",
                state: "succeeded",
                receipt: {
                  diagnostics: [`revisionHash ${REVISION}`],
                  outputs: [
                    {
                      id: "out-png-bbbbbbbb",
                      sha256: ARTIFACT_SHA,
                      mediaType: "image/png",
                      bytes: 12,
                    },
                  ],
                },
              },
            ],
          });
        }
        if (url.includes(`/api/v1/artifacts/${ARTIFACT_SHA}`)) {
          return new Response(PNG_BYTES, {
            status: 200,
            headers: { "content-type": "image/png" },
          });
        }
        return new Response("missing", { status: 404 });
      }),
    );

    const observed = await observeDesign({
      kind: "artwork",
      revision: REVISION,
    });
    expect(observed.isError).toBeFalsy();
    expect(observed.structuredContent).toMatchObject({
      kind: "artwork",
      revision: REVISION,
      artifactId: ARTIFACT_SHA,
    });
    expect(typeof observed.structuredContent?.artifactId).toBe("string");
    expect(observed.structuredContent?.artifactId).not.toBeNull();
  });

  it("observe returns service_unavailable when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      }),
    );
    const observed = await observeDesign({
      kind: "contours",
      revision: REVISION,
    });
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
    const observed = await observeDesign({
      kind: "evaluation-board",
      revision: REVISION,
    });
    expect(observed.structuredContent).toMatchObject({
      kind: "evaluation-board",
      revision: REVISION,
      artifactId: null,
      diagnostics: ["observation_not_rendered"],
    });
  });

  it("reconstruct posts study.generate and is not adopt", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/api/v1/operations") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          operation?: string;
        };
        expect(body.operation).toBe("study.generate");
        expect(body.operation).not.toBe("study.adopt");
        return Response.json(
          { id: "job_gen", state: "queued", operation: "study.generate" },
          { status: 202 },
        );
      }
      if (url.endsWith("/api/v1/jobs/job_gen")) {
        return Response.json({
          id: "job_gen",
          operation: "study.generate",
          state: "succeeded",
          receipt: {
            operation: "study.generate",
            diagnostics: ["studyId=study_1"],
            outputs: [],
          },
        });
      }
      if (url.includes("/adopt")) {
        throw new Error("reconstruct must not call adopt");
      }
      return new Response("unexpected", { status: 500 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await reconstructViaService({
      referencePath: "/tmp/mark.png",
      componentId: "mark",
    });

    expect(result.structuredContent).toMatchObject({
      ok: true,
      operation: "study.generate",
      adopted: false,
      jobId: "job_gen",
    });

    const posted = fetchMock.mock.calls.find((call) => {
      const url = String(call[0]);
      const method = String(call[1]?.method ?? "GET").toUpperCase();
      return url.endsWith("/api/v1/operations") && method === "POST";
    });
    expect(posted).toBeDefined();
    const postedBody = JSON.parse(String(posted?.[1]?.body ?? "{}")) as {
      operation?: string;
      parameters?: { referencePath?: string; componentId?: string };
    };
    expect(postedBody.operation).toBe("study.generate");
    expect(postedBody.parameters?.referencePath).toBe("/tmp/mark.png");
    expect(postedBody.parameters?.componentId).toBe("mark");

    for (const call of fetchMock.mock.calls) {
      expect(String(call[0])).not.toMatch(/\/adopt/);
      const body = call[1]?.body;
      if (typeof body === "string") {
        expect(body).not.toMatch(/study\.adopt/);
      }
    }
  });
});
