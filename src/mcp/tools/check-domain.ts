import type { McpServer } from "@modelcontextprotocol/server";
import { checkDomain } from "../../core/rdap";
import type { DomainCheck } from "../../core/types";
import { line } from "../format";
import { domainCheckJson } from "../schema";
import { asObject, fail, ok, output, schema } from "../standard-schema";

const input = schema<{ domain: string }>(
  {
    type: "object",
    properties: {
      domain: {
        type: "string",
        description: "A domain like 'example.com'. Scheme, path, and 'www.' are stripped.",
      },
    },
    required: ["domain"],
    additionalProperties: false,
  },
  (value) => {
    const obj = asObject(value);
    if (!obj) return fail("expected an object");
    if (typeof obj.domain !== "string") return fail("domain must be a string", ["domain"]);
    return ok({ domain: obj.domain });
  },
);

export function registerCheckDomain(server: McpServer): void {
  server.registerTool(
    "check_domain",
    {
      description:
        "Check whether a single domain is available for registration, via RDAP. " +
        "Returns available / registered / unknown, plus registrar and dates when registered. " +
        "'available' means the name is not present in the registry — premium, reserved, or " +
        "sunrise-restricted names can report available yet still be unregistrable.",
      inputSchema: input,
      outputSchema: output<DomainCheck>(domainCheckJson),
    },
    async ({ domain }) => {
      const result = await checkDomain(domain);
      return { content: [{ type: "text", text: line(result) }], structuredContent: result };
    },
  );
}
