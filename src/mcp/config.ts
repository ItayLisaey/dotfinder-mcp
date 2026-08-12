// Server-wide constants.

export const NAME = "dotfinder-mcp";
export const VERSION = "0.1.0";

/** The tools this server exposes, in listing order. */
export const TOOL_NAMES = ["check_domain", "check_domains", "check_variants"] as const;

/** Max domains accepted by check_domains / TLDs by check_variants in one call. */
export const MAX_BATCH = 50;

// All RDAP-backed so results are authoritative (dropped .co — it has no public RDAP).
export const DEFAULT_TLDS = ["com", "io", "ai", "org", "net", "app", "dev", "xyz"];
