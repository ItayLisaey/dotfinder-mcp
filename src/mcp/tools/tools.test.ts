import { afterEach, describe, expect, it, vi } from "vitest";
import type { DomainCheck } from "../../core/types";
import { DEFAULT_TLDS, MAX_BATCH } from "../config";
import { registerCheckDomain } from "./check-domain";
import { registerCheckDomains } from "./check-domains";
import { registerCheckVariants } from "./check-variants";

// Mock the engine so these tests exercise tool WIRING (schema + handler),
// not the RDAP network path (covered in core/rdap.test.ts).
vi.mock("../../core/rdap", () => ({
  checkDomain: vi.fn(),
  checkDomains: vi.fn(),
}));
import { checkDomain, checkDomains } from "../../core/rdap";

const mockCheckDomain = vi.mocked(checkDomain);
const mockCheckDomains = vi.mocked(checkDomains);

// A stand-in McpServer that records whatever registerTool() is handed, so we can
// poke the schema and invoke the handler directly. The tool modules only import
// McpServer as a type, so no real SDK is loaded.
interface Captured {
  name: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (args: any) => Promise<any>;
}

function capture(register: (server: never) => void): Captured {
  const tools: Captured[] = [];
  const fakeServer = {
    registerTool(name: string, config: unknown, handler: unknown) {
      tools.push({ name, config, handler } as Captured);
    },
  };
  register(fakeServer as never);
  return tools[0];
}

const available = (domain: string): DomainCheck => ({
  domain,
  status: "available",
  available: true,
  confidence: "high",
  source: "rdap",
});
const registered = (domain: string): DomainCheck => ({
  domain,
  status: "registered",
  available: false,
  source: "rdap",
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("check_domain tool", () => {
  const tool = capture(registerCheckDomain);
  const std = tool.config.inputSchema["~standard"];

  it("validates a well-formed input", () => {
    expect(std.validate({ domain: "acme.com" })).toEqual({ value: { domain: "acme.com" } });
  });

  it("keeps only the domain field, dropping unknown keys (defense in depth)", () => {
    expect(std.validate({ domain: "acme.com", evil: true })).toEqual({
      value: { domain: "acme.com" },
    });
  });

  it("rejects a non-object and a non-string domain", () => {
    expect("issues" in std.validate("acme.com")).toBe(true);
    expect(std.validate({ domain: 123 }).issues[0].path).toEqual(["domain"]);
  });

  it("advertises JSON Schema requiring domain and forbidding extras", () => {
    const js = std.jsonSchema.input();
    expect(js.required).toEqual(["domain"]);
    expect(js.additionalProperties).toBe(false);
  });

  it("handler calls the engine and returns structuredContent + the exact rendered line", async () => {
    const result = available("acme.com");
    mockCheckDomain.mockResolvedValueOnce(result);
    const out = await tool.handler({ domain: "acme.com" });
    expect(mockCheckDomain).toHaveBeenCalledWith("acme.com");
    expect(out.structuredContent).toEqual(result);
    expect(out.content[0].text).toBe("✅ acme.com — available");
  });
});

describe("check_domains tool", () => {
  const tool = capture(registerCheckDomains);
  const std = tool.config.inputSchema["~standard"];

  it("accepts a non-empty array of strings", () => {
    expect(std.validate({ domains: ["a.com", "b.io"] })).toEqual({
      value: { domains: ["a.com", "b.io"] },
    });
  });

  it(`enforces the 1..${MAX_BATCH} size window exactly at the boundaries`, () => {
    const atLimit = Array.from({ length: MAX_BATCH }, (_, i) => `d${i}.com`);
    expect("value" in std.validate({ domains: ["only.com"] })).toBe(true); // 1 ok
    expect("value" in std.validate({ domains: atLimit })).toBe(true); // MAX ok
    expect(std.validate({ domains: [] }).issues[0].path).toEqual(["domains"]); // 0 rejected
    expect("issues" in std.validate({ domains: [...atLimit, "x.com"] })).toBe(true); // MAX+1 rejected
  });

  it("rejects a non-array value and non-string members", () => {
    expect("issues" in std.validate({ domains: "a.com" })).toBe(true);
    expect("issues" in std.validate({ domains: ["a.com", 7] })).toBe(true);
  });

  it("advertises min/maxItems matching the runtime window", () => {
    const js = std.jsonSchema.input();
    expect(js.properties.domains.minItems).toBe(1);
    expect(js.properties.domains.maxItems).toBe(MAX_BATCH);
  });

  it("handler returns per-domain results and a summary that matches them", async () => {
    const results = [registered("a.com"), available("b.io")];
    mockCheckDomains.mockResolvedValueOnce(results);
    const out = await tool.handler({ domains: ["a.com", "b.io"] });
    expect(mockCheckDomains).toHaveBeenCalledWith(["a.com", "b.io"]);
    expect(out.structuredContent.results).toEqual(results);
    expect(out.structuredContent.summary).toEqual({
      total: 2,
      available: 1,
      registered: 1,
      unknown: 0,
    });
    expect(out.content[0].text.split("\n")).toHaveLength(2);
  });
});

describe("check_variants tool", () => {
  const tool = capture(registerCheckVariants);
  const std = tool.config.inputSchema["~standard"];

  it("accepts a name alone or with explicit tlds", () => {
    expect(std.validate({ name: "acme" })).toEqual({ value: { name: "acme", tlds: undefined } });
    expect(std.validate({ name: "acme", tlds: ["com", "io"] })).toEqual({
      value: { name: "acme", tlds: ["com", "io"] },
    });
  });

  it("accepts an empty tlds array (the handler falls back to defaults)", () => {
    expect(std.validate({ name: "acme", tlds: [] })).toEqual({ value: { name: "acme", tlds: [] } });
  });

  it("requires a name and rejects bad tlds", () => {
    expect(std.validate({ tlds: ["com"] }).issues[0].path).toEqual(["name"]);
    expect("issues" in std.validate({ name: "acme", tlds: [1] })).toBe(true);
    const tooMany = Array.from({ length: MAX_BATCH + 1 }, (_, i) => `t${i}`);
    expect(std.validate({ name: "acme", tlds: tooMany }).issues[0].path).toEqual(["tlds"]);
  });

  it("handler expands the base across DEFAULT_TLDS and lists only available hits, in order", async () => {
    mockCheckDomains.mockImplementationOnce(async (domains: string[]) =>
      domains.map((d) => (d === "acme.io" || d === "acme.dev" ? available(d) : registered(d))),
    );
    const out = await tool.handler({ name: "acme" });
    expect(mockCheckDomains.mock.calls[0][0]).toEqual(DEFAULT_TLDS.map((t) => `acme.${t}`));
    expect(out.structuredContent.base).toBe("acme");
    expect(out.structuredContent.available).toEqual(["acme.io", "acme.dev"]);
  });

  it("handler treats an empty tlds array the same as omitted (uses defaults)", async () => {
    mockCheckDomains.mockResolvedValueOnce(DEFAULT_TLDS.map((t) => registered(`acme.${t}`)));
    await tool.handler({ name: "acme", tlds: [] });
    expect(mockCheckDomains.mock.calls[0][0]).toEqual(DEFAULT_TLDS.map((t) => `acme.${t}`));
  });

  it("handler honors caller-supplied tlds", async () => {
    mockCheckDomains.mockResolvedValueOnce([available("acme.dev")]);
    await tool.handler({ name: "acme", tlds: ["dev"] });
    expect(mockCheckDomains.mock.calls[0][0]).toEqual(["acme.dev"]);
  });
});
