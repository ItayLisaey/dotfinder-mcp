import { describe, expect, it } from "vitest";
import { line, summarize } from "./format";
import type { DomainCheck } from "../core/types";

const available: DomainCheck = {
  domain: "free.com",
  status: "available",
  available: true,
  confidence: "high",
  source: "rdap",
};

const registered: DomainCheck = {
  domain: "taken.com",
  status: "registered",
  available: false,
  registrar: "Acme Registrar",
  expiryDate: "2030-01-01T00:00:00Z",
  source: "rdap",
};

describe("line", () => {
  it("renders available", () => {
    expect(line(available)).toBe("✅ free.com — available");
  });

  it("renders registered with registrar and expiry", () => {
    expect(line(registered)).toBe(
      "❌ taken.com — registered (registrar: Acme Registrar, expires: 2030-01-01T00:00:00Z)",
    );
  });

  it("appends 'dropping soon' when flagged", () => {
    expect(line({ ...registered, droppingSoon: true })).toContain("dropping soon");
  });

  it("renders registered without parentheses when nothing extra is known", () => {
    const bare: DomainCheck = { domain: "x.com", status: "registered", available: false, source: "rdap" };
    expect(line(bare)).toBe("❌ x.com — registered");
  });

  it("renders unknown with the reason's message", () => {
    const unknown: DomainCheck = {
      domain: "x.de",
      status: "unknown",
      available: null,
      reason: { code: "no_rdap_service", group: "coverage", message: "No RDAP for .de." },
      source: "rdap",
    };
    expect(line(unknown)).toBe("❓ x.de — unknown (No RDAP for .de.)");
  });

  it("falls back to 'no reason' when unknown lacks a reason", () => {
    const unknown: DomainCheck = { domain: "x.com", status: "unknown", available: null, source: "rdap" };
    expect(line(unknown)).toBe("❓ x.com — unknown (no reason)");
  });
});

describe("summarize", () => {
  it("counts each status and the total", () => {
    const s = summarize([available, registered, { ...registered, domain: "b.com" }, {
      domain: "x.de",
      status: "unknown",
      available: null,
      source: "rdap",
    }]);
    expect(s).toEqual({ total: 4, available: 1, registered: 2, unknown: 1 });
  });

  it("handles an empty batch", () => {
    expect(summarize([])).toEqual({ total: 0, available: 0, registered: 0, unknown: 0 });
  });
});
