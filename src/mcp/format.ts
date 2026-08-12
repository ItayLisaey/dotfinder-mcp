// Presentation helpers: turn engine results into the human-readable `content`
// text and the numeric summary shared by the batch tools.

import type { DomainCheck } from "../core/types";

export function summarize(results: DomainCheck[]) {
  return {
    total: results.length,
    available: results.filter((r) => r.status === "available").length,
    registered: results.filter((r) => r.status === "registered").length,
    unknown: results.filter((r) => r.status === "unknown").length,
  };
}

/** One line per domain, e.g. "✅ acme.com — available". */
export function line(r: DomainCheck): string {
  if (r.status === "available") return `✅ ${r.domain} — available`;
  if (r.status === "registered") {
    const bits = [
      r.registrar && `registrar: ${r.registrar}`,
      r.expiryDate && `expires: ${r.expiryDate}`,
      r.droppingSoon && "dropping soon",
    ]
      .filter(Boolean)
      .join(", ");
    return `❌ ${r.domain} — registered${bits ? ` (${bits})` : ""}`;
  }
  return `❓ ${r.domain} — unknown (${r.reason?.message ?? "no reason"})`;
}

/** Multi-line block for batch results. */
export function lines(results: DomainCheck[]): string {
  return results.map(line).join("\n");
}
