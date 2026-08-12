// A tiny zero-dependency Standard Schema (v1) + JSON Schema adapter.
//
// @modelcontextprotocol/server accepts tool schemas that expose BOTH a
// validator (StandardSchemaV1) and a JSON Schema converter (StandardJSONSchemaV1)
// on their `~standard` prop. Zod v4 satisfies this but is comparatively heavy;
// valibot satisfies only the validator half. So we implement the contract
// directly — no validation library, minimal memory, full control of the schema.

export type Json = Record<string, unknown>;

export interface Issue {
  message: string;
  path?: PropertyKey[];
}
export type Validated<T> = { value: T } | { issues: Issue[] };

/** The exact shape `registerTool` wants for input/output schemas. */
export interface StandardSchema<T> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly types?: { input: T; output: T };
    validate(value: unknown): Validated<T>;
    readonly jsonSchema: {
      input(): Json;
      output(): Json;
    };
  };
}

/** Build a schema from a JSON Schema object and a validate function. */
export function schema<T>(json: Json, validate: (value: unknown) => Validated<T>): StandardSchema<T> {
  return {
    "~standard": {
      version: 1,
      vendor: "dotfinder",
      validate,
      jsonSchema: { input: () => json, output: () => json },
    },
  };
}

/**
 * Output schema for values WE produce and therefore trust: advertises the JSON
 * Schema to clients but skips re-validation (pass-through).
 */
export function output<T>(json: Json): StandardSchema<T> {
  return schema<T>(json, (value) => ({ value: value as T }));
}

export const ok = <T>(value: T): Validated<T> => ({ value });
export const fail = (message: string, path?: PropertyKey[]): Validated<never> => ({
  issues: [{ message, path }],
});

// --- small guards for hand-written validators --------------------------------

export function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
