// Structured, grouped reasons for a non-authoritative ("unknown") result.
// A reason is machine-readable (`code` + `group`) and human-readable (`message`),
// so both the model and a person get a clear, consistent explanation.

export type ReasonGroup =
  | "input" // the caller gave us something we can't check
  | "coverage" // RDAP simply doesn't cover this TLD
  | "upstream" // the RDAP registry failed or throttled us
  | "internal"; // something on our side broke

export interface Reason {
  /** Stable snake_case identifier, safe to branch on. */
  code: string;
  group: ReasonGroup;
  /** One-line explanation suitable for showing to a person. */
  message: string;
  /** Optional extra context (e.g. an upstream status or error text). */
  detail?: string;
}

/** Grouped catalog of every reason a check can come back "unknown". */
export const Reasons = {
  // --- input -------------------------------------------------------------
  invalidDomain(input: string): Reason {
    return {
      code: "invalid_domain",
      group: "input",
      message: `"${input}" is not a valid domain name.`,
    };
  },

  // --- coverage ----------------------------------------------------------
  noRdapService(tld: string): Reason {
    return {
      code: "no_rdap_service",
      group: "coverage",
      message: `No public RDAP service is published for the .${tld} TLD, so availability can't be determined.`,
    };
  },

  // --- upstream ----------------------------------------------------------
  rateLimited(): Reason {
    return {
      code: "rate_limited",
      group: "upstream",
      message: "The RDAP registry is rate-limiting requests. Try again shortly.",
    };
  },
  rdapUnavailable(status: number): Reason {
    return {
      code: "rdap_unavailable",
      group: "upstream",
      message: "The RDAP registry returned an unexpected response.",
      detail: `HTTP ${status}`,
    };
  },
  timeout(): Reason {
    return {
      code: "timeout",
      group: "upstream",
      message: "The RDAP registry did not respond in time.",
    };
  },
  networkError(detail: string): Reason {
    return {
      code: "network_error",
      group: "upstream",
      message: "Could not reach the RDAP registry.",
      detail,
    };
  },

  // --- internal ----------------------------------------------------------
  bootstrapError(detail: string): Reason {
    return {
      code: "bootstrap_error",
      group: "internal",
      message: "Failed to load the IANA RDAP bootstrap registry.",
      detail,
    };
  },
} as const;
