import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createSolidifyMcpServer } from "./server.js";

/** Start the MCP server over stdio (Cursor / Claude Code default). */
export async function startStdioServer(): Promise<void> {
  const server = createSolidifyMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
