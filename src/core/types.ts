// Public types for the domain-checking engine.

import type { Reason } from "./reasons";

export type DomainStatus = "available" | "registered" | "unknown";

export interface DomainCheck {
  domain: string;
  status: DomainStatus;
  /** true = available, false = registered, null = unknown. */
  available: boolean | null;
  /**
   * How much to trust `available`. RDAP answers "is this name in the registry",
   * not "can I buy it". A 404 is authoritative for the former but premium,
   * reserved, and sunrise-restricted names return 404 yet stay unregistrable —
   * so `available: true` is "high" confidence, never a purchase guarantee.
   */
  confidence?: "high";
  /**
   * True when a registered domain is in its delete lifecycle (redemption period
   * or pending delete) and will likely become available soon (RFC 8056).
   */
  droppingSoon?: boolean;
  registrar?: string;
  createdDate?: string;
  expiryDate?: string;
  rdapStatuses?: string[];
  nameservers?: string[];
  /** Present when status is "unknown": a structured, grouped explanation. */
  reason?: Reason;
  source: "rdap";
}
