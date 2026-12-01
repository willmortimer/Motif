/**
 * Motif MCP stdio server — re-exports the service-backed tools from @motif/mcp.
 * Creative operations call the Motif HTTP API; they do not import CLI command modules.
 */
export {
  createMotifMcpServer,
  startMotifMcpServer,
} from "@motif/mcp";
