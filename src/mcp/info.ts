// GET / and /health — a small discovery/health document.

import { NAME, TOOL_NAMES, VERSION } from "./config";

const INFO = {
  name: NAME,
  version: VERSION,
  status: "ok",
  transport: "streamable-http",
  endpoint: "/mcp",
  docs: "/llms.txt",
  tools: TOOL_NAMES,
} as const;

export function isInfoRequest(request: Request): boolean {
  if (request.method !== "GET") return false;
  const { pathname } = new URL(request.url);
  return pathname === "/" || pathname === "/health";
}

export function infoResponse(): Response {
  return Response.json(INFO);
}
