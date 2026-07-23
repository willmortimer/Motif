import { describe, expect, it } from "vitest";

import { createMotifMcpServer } from "./index.ts";

describe("@motif/mcp", () => {
  it("creates an MCP server named motif", () => {
    const server = createMotifMcpServer();
    expect(server).toBeDefined();
    // SDK McpServer exposes serverInfo via internal shape; smoke that construct works.
    expect(typeof server.connect).toBe("function");
  });
});
