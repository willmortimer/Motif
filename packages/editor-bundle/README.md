# Motif editor + CI bundle

Templates for Phase 6 agent ecosystem integration. Copy into a host repo (or generate via docs).

## Cursor MCP

Copy [`cursor/mcp.json.example`](cursor/mcp.json.example) to `.cursor/mcp.json` (or merge into your Cursor MCP config):

```json
{
  "mcpServers": {
    "motif": {
      "command": "pnpm",
      "args": ["motif", "mcp", "--root", "."]
    }
  }
}
```

Or use the dedicated bin:

```json
{
  "mcpServers": {
    "motif": {
      "command": "npx",
      "args": ["motif-mcp", "--root", "."]
    }
  }
}
```

## VS Code tasks

Copy [`vscode/tasks.json`](vscode/tasks.json) into `.vscode/tasks.json` for Command Palette → Tasks: Run Task (`Motif: list`, `Motif: graph`, `Motif: ci`, …).

A full VS Code extension is deferred; tasks + MCP cover the agent/editor loop.

## GitHub Actions

Copy [`github/motif-ci.yml`](github/motif-ci.yml) into `.github/workflows/` for baseline-aware PR artifact bundles.
