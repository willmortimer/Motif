import type { McpFlags } from "../parse-argv.ts";
import { startMotifMcpServer } from "../mcp-server.ts";

/**
 * Start the Motif MCP stdio server (blocks until client disconnects).
 */
export async function runMcp(flags: McpFlags): Promise<void> {
  await startMotifMcpServer(
    flags.root !== undefined ? { root: flags.root } : {},
  );
}
