import { describe, expect, it } from "vitest";
import { asObject, fail, ok, output, schema, type Issue, type Validated } from "./standard-schema";

const json = {
  type: "object",
  properties: { x: { type: "string" } },
  required: ["x"],
  additionalProperties: false,
};

const validate = (v: unknown): Validated<{ x: string }> => {
  const o = asObject(v);
  if (!o) return fail("expected an object");
  if (typeof o.x !== "string") return fail("x must be a string", ["x"]);
  return ok({ x: o.x });
};

describe("schema()", () => {
  const std = schema<{ x: string }>(json, validate)["~standard"];

  it("carries the v1 version and vendor the MCP SDK dispatches on", () => {
    expect(std.version).toBe(1);
    expect(std.vendor).toBe("dotfinder");
  });

  it("advertises the provided JSON Schema to clients (input and output alike)", () => {
    expect(std.jsonSchema.input()).toEqual(json);
    expect(std.jsonSchema.output()).toEqual(json);
  });

  it("returns {value} with the validator's parsed result on success", () => {
    expect(std.validate({ x: "hi" })).toEqual({ value: { x: "hi" } });
  });

  it("returns {issues} carrying the failing field path", () => {
    const r = std.validate({ x: 1 });
    expect("issues" in r).toBe(true);
    if ("issues" in r) {
      expect(r.issues[0]).toEqual({ message: "x must be a string", path: ["x"] });
    }
  });

  it("rejects non-objects", () => {
    expect("issues" in std.validate("nope")).toBe(true);
    expect("issues" in std.validate(null)).toBe(true);
  });

  it("relays every issue a validator reports, not just the first", () => {
    const multi = schema<unknown>(json, () => ({
      issues: [
        { message: "one", path: ["a"] },
        { message: "two", path: ["b"] },
      ],
    }))["~standard"];
    const r = multi.validate({});
    expect("issues" in r && r.issues.map((i) => i.message)).toEqual(["one", "two"]);
  });
});

describe("output()", () => {
  const std = output<{ a: number }>({ type: "object" })["~standard"];

  it("trusts pre-produced data and passes it through unchanged", () => {
    const value = { a: 1, extra: "kept" };
    expect(std.validate(value)).toEqual({ value });
  });

  it("never rejects — validation is deliberately skipped for data we produce", () => {
    // If this ever starts returning {issues}, our own valid results could be
    // dropped by the SDK. The trust model is intentional; lock it down.
    expect(std.validate(null)).toEqual({ value: null });
    expect(std.validate("not an object")).toEqual({ value: "not an object" });
  });
});

describe("ok / fail helpers", () => {
  it("ok wraps a value", () => {
    expect(ok(42)).toEqual({ value: 42 });
  });

  it("fail wraps a single issue without a path", () => {
    const { issues } = fail("boom") as { issues: Issue[] };
    expect(issues).toHaveLength(1);
    expect(issues[0].message).toBe("boom");
    expect(issues[0].path).toBeUndefined();
  });

  it("fail records the path when given", () => {
    const { issues } = fail("bad", ["a", 0]) as { issues: Issue[] };
    expect(issues[0].path).toEqual(["a", 0]);
  });
});

describe("asObject guard", () => {
  it("accepts a plain object and returns the same reference (validators read from it)", () => {
    const o = { a: 1 };
    expect(asObject(o)).toBe(o);
  });

  it("rejects arrays, null, and primitives", () => {
    expect(asObject([])).toBeNull();
    expect(asObject(null)).toBeNull();
    expect(asObject("x")).toBeNull();
    expect(asObject(3)).toBeNull();
    expect(asObject(undefined)).toBeNull();
  });
});
