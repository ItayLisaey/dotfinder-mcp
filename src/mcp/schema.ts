// Shared JSON Schema fragments for tool outputs (draft-2020-12).
// Kept permissive (additionalProperties: true) so results never fail validation
// on a field we add later; the descriptions carry the contract for clients.

import type { Json } from "./standard-schema";

export const reasonJson: Json = {
  type: "object",
  description: "Why a result is 'unknown' — grouped and machine-readable.",
  properties: {
    code: { type: "string", description: "Stable identifier, e.g. 'no_rdap_service'." },
    group: {
      type: "string",
      enum: ["input", "coverage", "upstream", "internal"],
      description: "Which class of problem this is.",
    },
    message: { type: "string", description: "Human-readable explanation." },
    detail: { type: "string", description: "Optional extra context." },
  },
  required: ["code", "group", "message"],
  additionalProperties: true,
};

export const domainCheckJson: Json = {
  type: "object",
  properties: {
    domain: { type: "string" },
    status: { type: "string", enum: ["available", "registered", "unknown"] },
    available: {
      type: ["boolean", "null"],
      description: "true = available, false = registered, null = unknown.",
    },
    confidence: {
      type: "string",
      enum: ["high"],
      description: "Present when available; RDAP 404 is authoritative but not a purchase guarantee.",
    },
    droppingSoon: {
      type: "boolean",
      description: "Registered but in its delete lifecycle (RFC 8056) — likely free soon.",
    },
    registrar: { type: "string" },
    createdDate: { type: "string" },
    expiryDate: { type: "string" },
    rdapStatuses: { type: "array", items: { type: "string" } },
    nameservers: { type: "array", items: { type: "string" } },
    reason: reasonJson,
    source: { type: "string", enum: ["rdap"] },
  },
  required: ["domain", "status", "available", "source"],
  additionalProperties: true,
};

export const summaryJson: Json = {
  type: "object",
  properties: {
    total: { type: "integer" },
    available: { type: "integer" },
    registered: { type: "integer" },
    unknown: { type: "integer" },
  },
  required: ["total", "available", "registered", "unknown"],
  additionalProperties: false,
};
