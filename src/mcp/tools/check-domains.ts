import type { McpServer } from "@modelcontextprotocol/server";
import { checkDomains } from "../../core/rdap";
import type { DomainCheck } from "../../core/types";
import { MAX_BATCH } from "../config";
import { lines, summarize } from "../format";
import { domainCheckJson, summaryJson } from "../schema";
import { asObject, fail, ok, output, schema } from "../standard-schema";

interface Args {
  domains: string[];
}

const input = schema<Args>(
  {
    type: "object",
    properties: {
      domains: {
        type: "array",
        items: { type: "string" },
        minItems: 1,
        maxItems: MAX_BATCH,
        description: "Fully-qualified domains, e.g. ['acme.com', 'acme.io'].",
      },
    },
    required: ["domains"],
    additionalProperties: false,
  },
  (value) => {
    const obj = asObject(value);
    if (!obj) return fail("expected an object");
    const { domains } = obj;
    if (!Array.isArray(domains) || domains.some((d) => typeof d !== "string")) {
      return fail("domains must be an array of strings", ["domains"]);
    }
    if (domains.length < 1 || domains.length > MAX_BATCH) {
      return fail(`domains must contain between 1 and ${MAX_BATCH} items`, ["domains"]);
    }
    return ok({ domains: domains as string[] });
  },
);

export function registerCheckDomains(server: McpServer): void {
  server.registerTool(
    "check_domains",
    {
      description:
        `Check up to ${MAX_BATCH} domains at once for availability, via RDAP. ` +
        "Ideal for screening a list of candidate names.",
      inputSchema: input,
      outputSchema: output<{ results: DomainCheck[]; summary: ReturnType<typeof summarize> }>({
        type: "object",
        properties: {
          results: { type: "array", items: domainCheckJson },
          summary: summaryJson,
        },
        required: ["results", "summary"],
        additionalProperties: false,
      }),
    },
    async ({ domains }) => {
      const results = await checkDomains(domains);
      const payload = { results, summary: summarize(results) };
      return { content: [{ type: "text", text: lines(results) }], structuredContent: payload };
    },
  );
}
