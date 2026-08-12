# dotfinder-mcp

A lean **remote MCP server** that gives an AI model **domain-availability capability**, deployable to **Cloudflare Workers**.

It's the checking half of [dotfinder](https://github.com/) turned into a tool: the model brings the naming creativity, this server tells it what's actually free to register. Availability is resolved over **RDAP** (RFC 9082/9083) with the **IANA bootstrap registry** (RFC 9224) — the HTTP/JSON successor to WHOIS. That means plain `fetch`, structured data, and no raw TCP sockets — a natural fit for Workers.

## Tools

| Tool | Input | What it does |
| --- | --- | --- |
| `check_domain` | `domain: string` | Availability of one domain, with registrar + dates when registered. |
| `check_domains` | `domains: string[]` (≤ 50) | Batch screen a candidate list; returns per-domain results + a summary. |
| `check_variants` | `name: string`, `tlds?: string[]` | One base name across many TLDs (default: `com, io, ai, org, net, app, dev, xyz`). |

Every tool returns both a human-readable `content` block and spec-compliant `structuredContent` (declared via `outputSchema`).

**Status values:** `available` · `registered` · `unknown`. `unknown` always carries a structured `reason` — `{ code, group, message }` — e.g. `{ code: "no_rdap_service", group: "coverage", … }`, `rate_limited` (`upstream`), `invalid_domain` (`input`).

### Coverage note (RDAP-only, by design)
RDAP covers all gTLDs (`.com`, `.org`, `.io`, `.ai`, `.app`, `.dev`, `.xyz`, …). Some ccTLDs (notably `.co`) run no public RDAP service and will return `unknown`. `.io` isn't in IANA's bootstrap but does run RDAP, so it's wired in via a small verified override in `src/core/rdap.ts` (`RDAP_OVERRIDES`) — add more there as needed.

## Architecture

- **Transport:** stateless **Streamable HTTP** via `createMcpHandler` from `agents/mcp/server` — Cloudflare's current recommended pattern (`McpAgent`/SSE are legacy). No Durable Objects, no session state.
- **Endpoint:** `POST /mcp`. `GET /` and `GET /health` return a small discovery/health JSON.
- **No validation dependency:** tool schemas use a ~40-line zero-dependency Standard Schema + JSON Schema adapter (`src/mcp/standard-schema.ts`) instead of zod/valibot — leaner memory, full control of the advertised JSON Schema.
- **Structured errors:** an `unknown` result carries a grouped, machine-readable `reason` (`{ code, group, message }`) — groups are `input` · `coverage` · `upstream` · `internal` (`src/core/reasons.ts`).

### Layout — the domain engine (`core/`) is decoupled from the MCP/Worker shell (`mcp/`)

```
src/
  core/                 # pure domain-checking engine (reusable, no MCP/Workers deps)
    rdap.ts             #   bootstrap + lookup + retry + parse
    domain.ts           #   normalize / validate / build
    reasons.ts          #   grouped reason catalog
    types.ts            #   DomainStatus, DomainCheck
  mcp/                  # MCP server shell
    server.ts           #   createServer(): registers the tools
    tools/              #   one file per tool
      check-domain.ts
      check-domains.ts
      check-variants.ts
    schema.ts           #   shared JSON Schema fragments
    standard-schema.ts  #   zero-dep Standard Schema adapter
    format.ts           #   human-readable rendering
    auth.ts · config.ts · info.ts
  worker.ts             # entry: routing + auth + handler
```

## Develop & deploy

```bash
pnpm install
pnpm dev           # wrangler dev — local server on http://localhost:8787
pnpm typecheck     # tsc --noEmit
pnpm test          # vitest unit suite (network mocked)
pnpm test:e2e      # vitest against live RDAP servers
pnpm deploy        # wrangler deploy
```

Smoke test locally:

```bash
curl -s http://localhost:8787/health

curl -s -X POST http://localhost:8787/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"check_variants","arguments":{"name":"acme"}}}'
```

## Connecting a client

Point any MCP client at `https://<your-worker>.workers.dev/mcp` (Streamable HTTP).

**`GET /llms.txt`** is a self-describing, copy-pasteable setup guide with exact commands for
**Claude Code**, **OpenAI Codex**, and **Claude Desktop** (plus raw JSON-RPC) — served with
the deployment's real URL baked in. Quick reference:

```bash
# Claude Code
claude mcp add --transport http dotfinder https://<your-worker>.workers.dev/mcp

# OpenAI Codex
codex mcp add dotfinder --url https://<your-worker>.workers.dev/mcp
```

Or add it directly as a project config in `.mcp.json` (Claude Code):

```jsonc
{
  "mcpServers": {
    "dotfinder": { "type": "http", "url": "https://<your-worker>.workers.dev/mcp" }
  }
}
```

## Auth (configurable)

Set via the `AUTH_MODE` var in `wrangler.jsonc`:

- **`none`** (default) — public, read-only tool.
- **`bearer`** — requires `Authorization: Bearer <token>`. Set the secret:
  ```bash
  npx wrangler secret put AUTH_TOKEN
  ```
  then set `AUTH_MODE` to `bearer`.
- **`oauth`** — for the full Cloudflare remote-MCP OAuth pattern, wrap the handler with
  [`@cloudflare/workers-oauth-provider`](https://developers.cloudflare.com/agents/model-context-protocol/authorization/):
  ```ts
  import OAuthProvider from "@cloudflare/workers-oauth-provider";
  export default new OAuthProvider({
    apiRoute: "/mcp",
    apiHandler: mcp,            // the createMcpHandler(...) from src/worker.ts
    // authorizeEndpoint, tokenEndpoint, clientRegistrationEndpoint, defaultHandler, ...
  });
  ```
  Tools can read the authenticated principal via `getMcpAuthContext()` from `agents/mcp/server`. This path needs a KV binding and an identity provider, so it's left as a documented swap to keep the default deploy lean.

## References

- Cloudflare — [Remote MCP server](https://developers.cloudflare.com/agents/guides/remote-mcp-server/) · [MCP transport](https://developers.cloudflare.com/agents/model-context-protocol/transport/)
- MCP spec — [modelcontextprotocol.io](https://modelcontextprotocol.io)
- RDAP — [RFC 9082](https://www.rfc-editor.org/rfc/rfc9082) / [RFC 9083](https://www.rfc-editor.org/rfc/rfc9083) · bootstrap [RFC 9224](https://www.rfc-editor.org/rfc/rfc9224) · registry `https://data.iana.org/rdap/dns.json`
