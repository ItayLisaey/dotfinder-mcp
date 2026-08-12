// dotfinder-mcp — Worker entry point.
//
// A lean remote MCP server that gives an AI model domain-availability
// capability over RDAP. Transport: stateless Streamable HTTP via
// `createMcpHandler` (Cloudflare's current recommended pattern; McpAgent/SSE
// are legacy). Endpoint: POST /mcp. GET / and /health return discovery JSON.

import { createMcpHandler } from "agents/mcp/server";
import { checkAuth } from "./mcp/auth";
import { infoResponse, isInfoRequest } from "./mcp/info";
import { isLlmsTxtRequest, llmsTxtResponse } from "./mcp/llms-txt";
import { createServer } from "./mcp/server";

const mcp = createMcpHandler(createServer, { route: "/mcp" });

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Public discovery docs — reachable even when the /mcp endpoint requires auth.
    if (isInfoRequest(request)) return infoResponse();
    if (isLlmsTxtRequest(request)) return llmsTxtResponse(request);

    return checkAuth(env, request) ?? mcp(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
