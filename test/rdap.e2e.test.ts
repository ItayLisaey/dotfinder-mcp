import { describe, expect, it } from "vitest";
import { checkDomain } from "../src/core/rdap";

// These hit real RDAP servers. They assert on stable facts (google.com is
// registered; a long nonsense label is not) rather than volatile details.
describe("RDAP e2e (live network)", () => {
  it("reports a well-known domain as registered", async () => {
    const r = await checkDomain("google.com");
    expect(r.status).toBe("registered");
    expect(r.available).toBe(false);
    expect(r.registrar).toBeTruthy();
    expect(r.expiryDate).toBeTruthy();
  });

  it("reports an obviously-unused name as available", async () => {
    const r = await checkDomain("no-one-would-register-this-9q7w3z1x0v.com");
    expect(r.status).toBe("available");
    expect(r.available).toBe(true);
    expect(r.confidence).toBe("high");
  });

  it("resolves .io via the override and finds a registered domain", async () => {
    const r = await checkDomain("google.io");
    expect(r.status).toBe("registered");
  });

  it("returns unknown for a ccTLD with no public RDAP (.de)", async () => {
    const r = await checkDomain("example.de");
    expect(r.status).toBe("unknown");
    expect(r.reason?.code).toBe("no_rdap_service");
  });
});
