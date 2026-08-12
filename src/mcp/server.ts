// Assembles the MCP server: one McpServer with the three domain tools.

import { McpServer } from "@modelcontextprotocol/server";
import { NAME, VERSION } from "./config";
import { registerCheckDomain } from "./tools/check-domain";
import { registerCheckDomains } from "./tools/check-domains";
import { registerCheckVariants } from "./tools/check-variants";

export function createServer(): McpServer {
  const server = new McpServer({ name: NAME, version: VERSION });
  registerCheckDomain(server);
  registerCheckDomains(server);
  registerCheckVariants(server);
  return server;
}
