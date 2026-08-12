import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { __test, checkDomain, checkDomains } from "./rdap";

// A minimal IANA bootstrap. `.io` is intentionally absent so we also exercise
// the RDAP_OVERRIDES fallback; `co.uk` + `uk` exercise longest-suffix matching.
const BOOTSTRAP = {
  services: [
    [["com", "net"], ["https://rdap.test/gtld/"]],
    [["org"], ["https://rdap.test/org/"]],
    [["co.uk"], ["https://rdap.test/couk/"]],
    [["uk"], ["https://rdap.test/uk/"]],
  ],
};

const REGISTERED = {
  events: [
    { eventAction: "registration", eventDate: "2001-01-01T00:00:00Z" },
    { eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" },
  ],
  status: ["client transfer prohibited", "active"],
  nameservers: [{ ldhName: "NS1.EXAMPLE.COM" }, { ldhName: "ns2.example.com" }],
  entities: [
    {
      roles: ["registrar"],
      vcardArray: [
        "vcard",
        [
          ["version", {}, "text", "4.0"],
          ["fn", {}, "text", "Test Registrar, Inc."],
        ],
      ],
    },
  ],
};

// Registrar nested one level down inside a reseller entity — a common real shape.
const REGISTERED_NESTED = {
  status: ["active"],
  entities: [
    {
      roles: ["reseller"],
      entities: [
        {
          roles: ["registrar"],
          vcardArray: ["vcard", [["fn", {}, "text", "Nested Registrar LLC"]]],
        },
      ],
    },
  ],
};

const IANA = "https://data.iana.org/rdap/dns.json";

function rdapJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/rdap+json" },
  });
}

// Per-name call counter so we can model transiently-failing servers.
let callCounts: Map<string, number>;

function fakeFetch(input: RequestInfo | URL): Promise<Response> {
  const url = typeof input === "string" ? input : input.toString();
  if (url.startsWith(IANA)) return Promise.resolve(rdapJson(BOOTSTRAP));

  const match = url.match(/\/domain\/(.+)$/);
  const name = match ? decodeURIComponent(match[1]) : "";
  const n = (callCounts.get(name) ?? 0) + 1;
  callCounts.set(name, n);

  switch (name) {
    case "taken.com":
      return Promise.resolve(rdapJson(REGISTERED));
    case "nested.com":
      return Promise.resolve(rdapJson(REGISTERED_NESTED));
    case "brokenjson.com":
      return Promise.resolve(new Response("{ not json", { status: 200 }));
    case "redeeming.com":
      return Promise.resolve(rdapJson({ ...REGISTERED, status: ["redemption period"] }));
    case "deleting.com":
      return Promise.resolve(rdapJson({ ...REGISTERED, status: ["pendingDelete"] }));
    case "transferring.com":
      return Promise.resolve(rdapJson({ ...REGISTERED, status: ["pending transfer"] }));
    case "busy.com":
      return Promise.resolve(new Response("", { status: 429 }));
    case "oops.com":
      return Promise.resolve(new Response("", { status: 500 }));
    case "flaky500.com":
      return Promise.resolve(n === 1 ? new Response("", { status: 503 }) : rdapJson(REGISTERED));
    case "flakynet.com":
      return n === 1
        ? Promise.reject(new Error("ECONNRESET"))
        : Promise.resolve(new Response("", { status: 404 }));
    default:
      return Promise.resolve(new Response("", { status: 404 }));
  }
}

beforeEach(() => {
  callCounts = new Map();
  vi.stubGlobal("fetch", vi.fn(fakeFetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("checkDomain — availability", () => {
  it("reports a 404 as available with high confidence (never a guarantee)", async () => {
    const r = await checkDomain("free.com");
    expect(r.status).toBe("available");
    expect(r.available).toBe(true);
    expect(r.confidence).toBe("high");
    expect(r.source).toBe("rdap");
  });

  it("normalizes input before checking", async () => {
    const r = await checkDomain("https://WWW.free.com/path");
    expect(r.domain).toBe("free.com");
    expect(r.available).toBe(true);
  });
});

describe("checkDomain — registered", () => {
  it("parses registrar, dates, statuses, and lowercased nameservers", async () => {
    const r = await checkDomain("taken.com");
    expect(r.status).toBe("registered");
    expect(r.available).toBe(false);
    expect(r.registrar).toBe("Test Registrar, Inc.");
    expect(r.createdDate).toBe("2001-01-01T00:00:00Z");
    expect(r.expiryDate).toBe("2030-01-01T00:00:00Z");
    expect(r.nameservers).toEqual(["ns1.example.com", "ns2.example.com"]);
    expect(r.droppingSoon).toBeUndefined();
  });

  it("finds a registrar nested inside another entity", async () => {
    const r = await checkDomain("nested.com");
    expect(r.registrar).toBe("Nested Registrar LLC");
  });

  it("still reports registered when the RDAP body is unparseable", async () => {
    const r = await checkDomain("brokenjson.com");
    expect(r.status).toBe("registered");
    expect(r.available).toBe(false);
    expect(r.registrar).toBeUndefined();
    expect(r.expiryDate).toBeUndefined();
  });
});

describe("checkDomain — dropping soon", () => {
  it("flags redemption-period domains", async () => {
    expect((await checkDomain("redeeming.com")).droppingSoon).toBe(true);
  });

  it("flags pendingDelete (no-space variant)", async () => {
    expect((await checkDomain("deleting.com")).droppingSoon).toBe(true);
  });

  it("does NOT flag other pending states like pending transfer", async () => {
    const r = await checkDomain("transferring.com");
    expect(r.status).toBe("registered");
    expect(r.droppingSoon).toBeUndefined();
  });
});

describe("checkDomain — routing", () => {
  it("uses longest-suffix matching for multi-label TLDs (co.uk over uk)", async () => {
    await checkDomain("shop.example.co.uk");
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const hit = fetchMock.mock.calls.find(([u]) => String(u).includes("/domain/shop.example.co.uk"));
    expect(hit).toBeTruthy();
    expect(String(hit![0])).toContain("/couk/"); // not /uk/
  });

  it("resolves the .io override when bootstrap omits it", async () => {
    const r = await checkDomain("free.io");
    expect(r.status).toBe("available");
  });
});

describe("checkDomain — unknown", () => {
  it("returns invalid-domain without a network call", async () => {
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const before = fetchMock.mock.calls.length;
    const r = await checkDomain("not a domain");
    expect(r.reason?.code).toBe("invalid_domain");
    expect(r.reason?.group).toBe("input");
    expect(fetchMock.mock.calls.length).toBe(before); // no lookup attempted
  });

  it("returns no-rdap-service-for-tld for a TLD absent from bootstrap", async () => {
    const r = await checkDomain("example.zz");
    expect(r.reason?.code).toBe("no_rdap_service");
    expect(r.reason?.group).toBe("coverage");
  });

  it("surfaces rate limiting", async () => {
    const r = await checkDomain("busy.com");
    expect(r.reason?.code).toBe("rate_limited");
    expect(r.reason?.group).toBe("upstream");
  });
});

describe("checkDomain — retry semantics", () => {
  it("retries a persistent 5xx once, then reports the http status", async () => {
    const r = await checkDomain("oops.com");
    expect(r.reason?.code).toBe("rdap_unavailable");
    expect(r.reason?.detail).toBe("HTTP 500");
    const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
    const lookups = fetchMock.mock.calls.filter(([u]) => String(u).includes("/domain/oops.com"));
    expect(lookups.length).toBe(2);
  });

  it("recovers when a 5xx succeeds on the second attempt", async () => {
    const r = await checkDomain("flaky500.com");
    expect(r.status).toBe("registered");
  });

  it("retries once after a thrown network error", async () => {
    const r = await checkDomain("flakynet.com");
    expect(r.status).toBe("available");
  });
});

describe("getBootstrap — failure handling", () => {
  it("reports bootstrap-error when the cold fetch fails", async () => {
    __test.clearBootstrap();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(IANA)) return Promise.resolve(new Response("", { status: 503 }));
        return Promise.resolve(new Response("", { status: 404 }));
      }),
    );
    const r = await checkDomain("free.com");
    expect(r.status).toBe("unknown");
    expect(r.reason?.code).toBe("bootstrap_error");
    expect(r.reason?.group).toBe("internal");
  });

  it("serves a stale bootstrap when a refresh fails", async () => {
    __test.clearBootstrap();
    expect((await checkDomain("free.com")).status).toBe("available"); // primes cache
    __test.expireBootstrap();
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith(IANA)) return Promise.resolve(new Response("", { status: 500 }));
        return Promise.resolve(new Response("", { status: 404 }));
      }),
    );
    // Refresh fails, but the stale map still resolves the TLD.
    expect((await checkDomain("free.com")).status).toBe("available");
  });
});

describe("checkDomains — batch", () => {
  it("preserves positional order when items exceed concurrency", async () => {
    const list = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? "taken.com" : "free.com"));
    const results = await checkDomains(list, 2);
    expect(results.map((r) => r.domain)).toEqual(list);
    expect(results.map((r) => r.status)).toEqual(
      list.map((n) => (n === "taken.com" ? "registered" : "available")),
    );
  });
});
