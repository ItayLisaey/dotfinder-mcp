import { describe, expect, it } from "vitest";
import { checkAuth } from "./auth";

function request(authorization?: string): Request {
  const headers = new Headers();
  if (authorization) headers.set("Authorization", authorization);
  return new Request("https://worker.example/mcp", { method: "POST", headers });
}

describe("checkAuth", () => {
  it("allows through when AUTH_MODE is unset (default none)", () => {
    expect(checkAuth({} as Env, request())).toBeNull();
  });

  it("allows through when AUTH_MODE is explicitly none", () => {
    expect(checkAuth({ AUTH_MODE: "none" } as Env, request())).toBeNull();
  });

  it("rejects a missing token in bearer mode", async () => {
    const env = { AUTH_MODE: "bearer", AUTH_TOKEN: "s3cret" } as Env;
    const res = checkAuth(env, request());
    expect(res?.status).toBe(401);
    expect(res?.headers.get("WWW-Authenticate")).toBe("Bearer");
    await expect(res?.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it("rejects a wrong token in bearer mode", () => {
    const env = { AUTH_MODE: "bearer", AUTH_TOKEN: "s3cret" } as Env;
    expect(checkAuth(env, request("Bearer nope"))?.status).toBe(401);
  });

  it("rejects when bearer mode is on but no server token is configured", () => {
    const env = { AUTH_MODE: "bearer" } as Env;
    expect(checkAuth(env, request("Bearer anything"))?.status).toBe(401);
  });

  it("accepts the correct token (case-insensitive scheme)", () => {
    const env = { AUTH_MODE: "bearer", AUTH_TOKEN: "s3cret" } as Env;
    expect(checkAuth(env, request("bearer s3cret"))).toBeNull();
  });
});
