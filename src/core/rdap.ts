// RDAP (RFC 9082/9083) domain lookups + IANA bootstrap (RFC 9224).
// RDAP is the HTTP/JSON successor to WHOIS: plain fetch, structured data,
// and 404 == "domain not registered". Perfect fit for Cloudflare Workers.

import { isValidDomain, normalizeDomain, tldOf } from "./domain";
import { Reasons, type Reason } from "./reasons";
import type { DomainCheck } from "./types";

const IANA_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const BOOTSTRAP_TTL_MS = 24 * 60 * 60 * 1000; // 1 day
const LOOKUP_TIMEOUT_MS = 8000;

// RDAP endpoints for TLDs missing from IANA's (incomplete) ccTLD bootstrap but
// which do run a spec-compliant RDAP service. Verified to discriminate
// registered (200) vs available (404). Bootstrap entries always win over these.
const RDAP_OVERRIDES: Record<string, string> = {
  io: "https://rdap.identitydigital.services/rdap/",
};

interface Bootstrap {
  services: [string[], string[]][];
}

// Module-level memo. Workers isolates reuse this across requests while warm.
let bootstrapCache: { map: Map<string, string>; expires: number } | null = null;

async function getBootstrap(): Promise<Map<string, string>> {
  if (bootstrapCache && bootstrapCache.expires > Date.now()) {
    return bootstrapCache.map;
  }

  const res = await fetch(IANA_BOOTSTRAP_URL, {
    headers: { accept: "application/json" },
    // Let Cloudflare's edge cache absorb the load across all invocations.
    cf: { cacheTtl: 86400, cacheEverything: true },
  });
  if (!res.ok) {
    if (bootstrapCache) return bootstrapCache.map; // serve stale on failure
    throw new Error(`RDAP bootstrap fetch failed: ${res.status}`);
  }

  const data = (await res.json()) as Bootstrap;
  const map = new Map<string, string>();
  for (const [tlds, urls] of data.services) {
    const base = pickBaseUrl(urls);
    if (!base) continue;
    for (const tld of tlds) map.set(tld.toLowerCase(), base);
  }
  // Fill gaps only — never override an official IANA entry.
  for (const [tld, base] of Object.entries(RDAP_OVERRIDES)) {
    if (!map.has(tld)) map.set(tld, base);
  }

  bootstrapCache = { map, expires: Date.now() + BOOTSTRAP_TTL_MS };
  return map;
}

/** Prefer https, ensure a trailing slash so `domain/<name>` concatenates. */
function pickBaseUrl(urls: string[]): string | null {
  const chosen = urls.find((u) => u.startsWith("https://")) ?? urls[0];
  if (!chosen) return null;
  return chosen.endsWith("/") ? chosen : `${chosen}/`;
}

/** Longest-suffix match so `a.b.co.uk` resolves via `co.uk` then `uk`. */
function findRdapBase(domain: string, map: Map<string, string>): string | null {
  const labels = domain.split(".");
  for (let i = 1; i < labels.length; i++) {
    const suffix = labels.slice(i).join(".");
    const base = map.get(suffix);
    if (base) return base;
  }
  return null;
}

/** Check a single domain's registration status via RDAP. Never throws. */
export async function checkDomain(input: string): Promise<DomainCheck> {
  const domain = normalizeDomain(input);
  if (!domain || !isValidDomain(domain)) {
    return unknown(String(input), Reasons.invalidDomain(String(input)));
  }

  let base: string | null;
  try {
    base = findRdapBase(domain, await getBootstrap());
  } catch (err) {
    return unknown(domain, Reasons.bootstrapError(errMessage(err)));
  }
  if (!base) return unknown(domain, Reasons.noRdapService(tldOf(domain)));

  const url = `${base}domain/${encodeURIComponent(domain)}`;
  try {
    const res = await fetchWithRetry(url);
    if (res.status === 404) return available(domain);
    if (res.status === 200) return registered(domain, await safeJson(res));
    if (res.status === 429) return unknown(domain, Reasons.rateLimited());
    return unknown(domain, Reasons.rdapUnavailable(res.status));
  } catch (err) {
    const reason =
      err instanceof Error && err.name === "TimeoutError"
        ? Reasons.timeout()
        : Reasons.networkError(errMessage(err));
    return unknown(domain, reason);
  }
}

/** RDAP servers occasionally drop connections; retry once on transient faults. */
async function fetchWithRetry(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/rdap+json, application/json" },
        signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
        cf: { cacheTtl: 300, cacheEverything: true },
      });
      // 404/200/429 are authoritative; only retry transient 5xx.
      if (attempt === 0 && res.status >= 500) continue;
      return res;
    } catch (err) {
      if (attempt === 0) continue; // retry once on thrown network error
      throw err;
    }
  }
}

/** Bounded-concurrency batch check. */
export async function checkDomains(
  inputs: string[],
  concurrency = 8,
): Promise<DomainCheck[]> {
  const results: DomainCheck[] = new Array(inputs.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(concurrency, inputs.length) }, async () => {
    while (cursor < inputs.length) {
      const index = cursor++;
      results[index] = await checkDomain(inputs[index]);
    }
  });

  await Promise.all(workers);
  return results;
}

// --- RDAP response parsing ---------------------------------------------------

interface RdapDomain {
  events?: { eventAction?: string; eventDate?: string }[];
  status?: string[];
  nameservers?: { ldhName?: string }[];
  entities?: RdapEntity[];
}
interface RdapEntity {
  roles?: string[];
  vcardArray?: unknown;
  entities?: RdapEntity[];
}

function registered(domain: string, data: RdapDomain | null): DomainCheck {
  const eventDate = (action: string) =>
    data?.events?.find((e) => e.eventAction === action)?.eventDate;

  return {
    domain,
    status: "registered",
    available: false,
    droppingSoon: isDroppingSoon(data?.status) || undefined,
    registrar: findRegistrar(data?.entities),
    createdDate: eventDate("registration"),
    expiryDate: eventDate("expiration"),
    rdapStatuses: data?.status,
    nameservers: data?.nameservers
      ?.map((ns) => ns.ldhName?.toLowerCase())
      .filter((n): n is string => Boolean(n)),
    source: "rdap",
  };
}

// EPP lifecycle statuses (RFC 8056) meaning a domain is in its delete cycle:
// registered right now, but heading for the drop pool. Registries render these
// with or without a space ("redemption period" / "redemptionPeriod"), so we
// compare after removing whitespace.
const DROPPING_STATUSES = ["redemptionperiod", "pendingdelete"];
function isDroppingSoon(statuses?: string[]): boolean {
  if (!statuses) return false;
  return statuses.some((s) => {
    const normalized = s.toLowerCase().replace(/\s+/g, "");
    return DROPPING_STATUSES.includes(normalized);
  });
}

/** Registrar name lives in a jCard (vcardArray) on the registrar entity. */
function findRegistrar(entities?: RdapEntity[]): string | undefined {
  if (!entities) return undefined;
  for (const entity of entities) {
    if (entity.roles?.includes("registrar")) {
      const name = vcardValue(entity.vcardArray, "fn");
      if (name) return name;
    }
    const nested = findRegistrar(entity.entities);
    if (nested) return nested;
  }
  return undefined;
}

/** vcardArray = ["vcard", [ [prop, params, type, value], ... ]]. */
function vcardValue(vcard: unknown, prop: string): string | undefined {
  if (!Array.isArray(vcard) || !Array.isArray(vcard[1])) return undefined;
  for (const field of vcard[1] as unknown[]) {
    if (Array.isArray(field) && field[0] === prop && typeof field[3] === "string") {
      return field[3];
    }
  }
  return undefined;
}

// --- small helpers -----------------------------------------------------------

function available(domain: string): DomainCheck {
  // 404 is authoritative for "not in the registry", but never a guarantee the
  // name is registrable — premium/reserved/sunrise names report the same 404.
  return { domain, status: "available", available: true, confidence: "high", source: "rdap" };
}
function unknown(domain: string, reason: Reason): DomainCheck {
  return { domain, status: "unknown", available: null, reason, source: "rdap" };
}
async function safeJson(res: Response): Promise<RdapDomain | null> {
  try {
    return (await res.json()) as RdapDomain;
  } catch {
    return null;
  }
}
function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Test-only hooks. Not part of the public API. */
export const __test = {
  clearBootstrap(): void {
    bootstrapCache = null;
  },
  /** Force the cached bootstrap to look stale so the next call tries to refresh. */
  expireBootstrap(): void {
    if (bootstrapCache) bootstrapCache.expires = 0;
  },
};
