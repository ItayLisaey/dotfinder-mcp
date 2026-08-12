import { describe, expect, it } from "vitest";
import { isValidDomain, normalizeDomain, tldOf, toDomain } from "./domain";

describe("normalizeDomain", () => {
  it("lowercases and trims", () => {
    expect(normalizeDomain("  Example.COM ")).toBe("example.com");
  });

  it("strips scheme, path, query, and fragment", () => {
    expect(normalizeDomain("https://example.com/foo?bar=1#baz")).toBe("example.com");
  });

  it("strips userinfo and port", () => {
    expect(normalizeDomain("http://user:pass@example.com:8080/path")).toBe("example.com");
  });

  it("strips a leading www. and trailing dots", () => {
    expect(normalizeDomain("www.example.com.")).toBe("example.com");
  });

  it("keeps multi-label ccTLDs intact", () => {
    expect(normalizeDomain("https://shop.example.co.uk/")).toBe("shop.example.co.uk");
  });

  it("keeps only the host when several @ are present", () => {
    expect(normalizeDomain("a@b@example.com")).toBe("example.com");
  });

  it("returns null for empty-ish input", () => {
    expect(normalizeDomain("")).toBeNull();
    expect(normalizeDomain("   ")).toBeNull();
    expect(normalizeDomain("https://")).toBeNull();
  });
});

describe("isValidDomain", () => {
  it("accepts ordinary registrable domains", () => {
    expect(isValidDomain("example.com")).toBe(true);
    expect(isValidDomain("a.b.co.uk")).toBe(true);
    expect(isValidDomain("xn--80ak6aa92e.com")).toBe(true); // ASCII-compatible (punycode) form
    expect(isValidDomain("a1-b2.example-site.com")).toBe(true); // internal digits and hyphens
  });

  it("rejects bare labels, spaces, edge hyphens, and underscores", () => {
    expect(isValidDomain("example")).toBe(false); // no TLD
    expect(isValidDomain("not a domain")).toBe(false);
    expect(isValidDomain("bad-.com")).toBe(false); // trailing hyphen in label
    expect(isValidDomain("-bad.com")).toBe(false); // leading hyphen in label
    expect(isValidDomain("under_score.com")).toBe(false); // underscore not allowed
  });

  it("enforces the 63-char label limit", () => {
    expect(isValidDomain(`${"a".repeat(63)}.com`)).toBe(true);
    expect(isValidDomain(`${"a".repeat(64)}.com`)).toBe(false);
  });

  it("rejects names longer than 253 chars", () => {
    expect(isValidDomain(`${"a".repeat(250)}.com`)).toBe(false);
  });
});

describe("tldOf", () => {
  it("returns the final label", () => {
    expect(tldOf("example.com")).toBe("com");
    expect(tldOf("shop.example.co.uk")).toBe("uk");
    expect(tldOf("acme.io")).toBe("io");
  });
});

describe("toDomain", () => {
  it("joins a base name and TLD", () => {
    expect(toDomain("Acme", "com")).toBe("acme.com");
  });

  it("strips invalid characters and leading dots on the TLD", () => {
    expect(toDomain("A c!me", ".IO")).toBe("acme.io");
  });

  it("drops a leading www.", () => {
    expect(toDomain("www.acme", "dev")).toBe("acme.dev");
  });
});
