// GET /llms.txt — an LLM-facing guide (https://llmstxt.org convention) that
// explains how to connect to this server and how to deploy your own instance.

import { DEFAULT_TLDS, MAX_BATCH, NAME, TOOL_NAMES, VERSION } from "./config";

export function isLlmsTxtRequest(request: Request): boolean {
  if (request.method !== "GET") return false;
  return new URL(request.url).pathname === "/llms.txt";
}

export function llmsTxtResponse(request: Request): Response {
  const origin = new URL(request.url).origin;
  return new Response(render(origin), {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}

function render(origin: string): string {
  return `# ${NAME}

> A lean remote MCP server that gives an AI model domain-availability capability.
> It checks whether domains are registered using RDAP (RFC 9082/9083, the HTTP/JSON
> successor to WHOIS). The model supplies naming ideas; this server tells it what
> is actually free to register.

This server speaks the Model Context Protocol over stateless Streamable HTTP.
Endpoint: POST ${origin}/mcp — version ${VERSION}.

## Tools

- check_domain(domain: string)
  Check one domain. Returns { domain, status, available, confidence?, droppingSoon?,
  registrar?, createdDate?, expiryDate?, rdapStatuses?, nameservers?, reason?, source }.
- check_domains(domains: string[])  // up to ${MAX_BATCH}
  Batch-screen a candidate list. Returns { results: DomainCheck[], summary }.
- check_variants(name: string, tlds?: string[])
  One base name across many TLDs (default: ${DEFAULT_TLDS.join(", ")}).
  Returns { base, results: DomainCheck[], available: string[] }.

status is "available" | "registered" | "unknown". available is true | false | null.
When status is "unknown", reason is structured: { code, group, message, detail? } where
group is one of input | coverage | upstream | internal. Note: RDAP 404 means "not in the
registry" (high confidence) but never guarantees the name is purchasable — premium,
reserved, and sunrise names can report available yet be unregistrable.

## Connect this server to your MCP client

This is a remote server using the Streamable HTTP transport. Its URL is ${origin}/mcp.
If this server has auth enabled, send a bearer token as shown in each guide; if it's
public (the default), omit the token bits.

### Claude Code (CLI)

    # add it (default local scope):
    claude mcp add --transport http dotfinder ${origin}/mcp

    # available in every project (user scope):
    claude mcp add --transport http --scope user dotfinder ${origin}/mcp

    # with a bearer token:
    claude mcp add --transport http dotfinder ${origin}/mcp \\
      --header "Authorization: Bearer YOUR_TOKEN"

Verify with \`claude mcp list\` (look for "✔ Connected"); remove with
\`claude mcp remove dotfinder\`. To share with a repo instead, commit a \`.mcp.json\`:

    {
      "mcpServers": {
        "dotfinder": {
          "type": "http",
          "url": "${origin}/mcp"
        }
      }
    }

(For a token, add \`"headers": { "Authorization": "Bearer YOUR_TOKEN" }\` to that entry.)

### OpenAI Codex (CLI)

    # add a streamable-HTTP server by URL:
    codex mcp add dotfinder --url ${origin}/mcp

    # with a bearer token — Codex stores the ENV VAR NAME, not the token value:
    codex mcp add dotfinder --url ${origin}/mcp --bearer-token-env-var DOTFINDER_TOKEN

Verify with \`codex mcp list\`; remove with \`codex mcp remove dotfinder\`. Equivalently,
edit \`~/.codex/config.toml\`:

    [mcp_servers.dotfinder]
    url = "${origin}/mcp"
    # bearer_token_env_var = "DOTFINDER_TOKEN"
    # startup_timeout_sec = 10
    # tool_timeout_sec = 60

### Claude Desktop

Settings → Connectors → "Add custom connector", then paste ${origin}/mcp as the URL.
Remote (Streamable HTTP) connectors are supported directly — no local bridge needed.

### Any client / raw JSON-RPC

Send \`Accept: application/json, text/event-stream\`:

    curl -X POST ${origin}/mcp \\
      -H 'Content-Type: application/json' \\
      -H 'Accept: application/json, text/event-stream' \\
      -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
           "params":{"name":"check_variants","arguments":{"name":"acme"}}}'

GET ${origin}/health returns a small discovery document; this file lives at
${origin}/llms.txt.

## Deploy your own instance

Prerequisites: Node.js, pnpm, and a Cloudflare account (with wrangler installed via the
devDependency). No API keys are required — RDAP is public.

Project shape (TypeScript, deployed to Cloudflare Workers):

- package.json — dependencies: "@modelcontextprotocol/server" and "agents"
  (no validation library needed). Scripts: dev = "wrangler dev", deploy = "wrangler deploy".
- wrangler.jsonc — { "name": "${NAME}", "main": "src/worker.ts",
  "compatibility_date": "2026-06-11", "compatibility_flags": ["nodejs_compat"] }.
- src/worker.ts — the entry. Build the handler once and route:

    import { createMcpHandler } from "agents/mcp/server";
    import { McpServer } from "@modelcontextprotocol/server";

    function createServer() {
      const server = new McpServer({ name: "${NAME}", version: "${VERSION}" });
      // Register ${TOOL_NAMES.join(", ")} with server.registerTool(name, { description,
      // inputSchema, outputSchema }, handler). inputSchema/outputSchema must be a
      // StandardSchemaWithJSON (zod v4 works; or hand-roll a tiny zero-dep adapter whose
      // "~standard" exposes both validate() and jsonSchema.input()/output()).
      return server;
    }

    const mcp = createMcpHandler(createServer, { route: "/mcp" });
    export default {
      async fetch(request, env, ctx) { return mcp(request, env, ctx); },
    };

Availability logic (implement in a tool handler):

1. Load the IANA RDAP bootstrap once and cache it:
   GET https://data.iana.org/rdap/dns.json — services: [ [ [tlds...], [rdapBaseUrls...] ] ].
   Build a map of TLD -> base URL (prefer https, ensure a trailing slash).
2. Resolve a domain's RDAP base by longest matching suffix of its labels.
3. GET <base>domain/<domain> with Accept: application/rdap+json.
   404 -> available. 200 -> registered (parse registrar from the registrar entity's
   vcard "fn", and events for registration/expiration dates). 429 -> rate limited.
   Other/5xx -> unknown; retry a 5xx or dropped connection once.
4. Some TLDs have no public RDAP (e.g. .co) -> return status "unknown". .io is absent from
   the IANA bootstrap but serves RDAP at https://rdap.identitydigital.services/rdap/ — add
   such gaps as overrides.

Then: pnpm install && pnpm dev (local) or pnpm deploy (to Cloudflare). Your server will be
reachable at https://<worker-name>.<subdomain>.workers.dev/mcp.

## References

- Model Context Protocol: https://modelcontextprotocol.io
- Cloudflare remote MCP servers: https://developers.cloudflare.com/agents/guides/remote-mcp-server/
- RDAP: RFC 9082, RFC 9083; bootstrap RFC 9224; registry https://data.iana.org/rdap/dns.json
`;
}
