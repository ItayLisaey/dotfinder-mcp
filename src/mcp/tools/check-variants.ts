import type { McpServer } from "@modelcontextprotocol/server";
import { toDomain } from "../../core/domain";
import { checkDomains } from "../../core/rdap";
import type { DomainCheck } from "../../core/types";
import { DEFAULT_TLDS, MAX_BATCH } from "../config";
import { lines } from "../format";
import { domainCheckJson } from "../schema";
import { asObject, fail, ok, output, schema } from "../standard-schema";

interface Args {
  name: string;
  tlds?: string[];
}

const input = schema<Args>(
  {
    type: "object",
    properties: {
      name: { type: "string", description: "Base name without a TLD, e.g. 'acme'." },
      tlds: {
        type: "array",
        items: { type: "string" },
        maxItems: MAX_BATCH,
        description: `TLDs to try. Defaults to: ${DEFAULT_TLDS.join(", ")}.`,
      },
    },
    required: ["name"],
    additionalProperties: false,
  },
  (value) => {
    const obj = asObject(value);
    if (!obj) return fail("expected an object");
    if (typeof obj.name !== "string") return fail("name must be a string", ["name"]);
    if (obj.tlds !== undefined) {
      if (!Array.isArray(obj.tlds) || obj.tlds.some((t) => typeof t !== "string")) {
        return fail("tlds must be an array of strings", ["tlds"]);
      }
      if (obj.tlds.length > MAX_BATCH) {
        return fail(`tlds must contain at most ${MAX_BATCH} items`, ["tlds"]);
      }
    }
    return ok({ name: obj.name, tlds: obj.tlds as string[] | undefined });
  },
);

export function registerCheckVariants(server: McpServer): void {
  server.registerTool(
    "check_variants",
    {
      description:
        "Check one base name across many TLDs (e.g. 'acme' -> acme.com, acme.io, ...). " +
        "Returns availability for each and the list of available ones.",
      inputSchema: input,
      outputSchema: output<{ base: string; results: DomainCheck[]; available: string[] }>({
        type: "object",
        properties: {
          base: { type: "string" },
          results: { type: "array", items: domainCheckJson },
          available: { type: "array", items: { type: "string" } },
        },
        required: ["base", "results", "available"],
        additionalProperties: false,
      }),
    },
    async ({ name, tlds }) => {
      const list = (tlds?.length ? tlds : DEFAULT_TLDS).map((tld) => toDomain(name, tld));
      const results = await checkDomains(list);
      const payload = {
        base: name,
        results,
        available: results.filter((r) => r.status === "available").map((r) => r.domain),
      };
      return { content: [{ type: "text", text: lines(results) }], structuredContent: payload };
    },
  );
}
