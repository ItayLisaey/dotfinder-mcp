// Domain string normalization + validation. No network here — pure helpers.

const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// A registrable domain: at least two dot-separated labels (name + TLD).
const DOMAIN_RE = new RegExp(`^${LABEL}(?:\\.${LABEL})+$`);

/**
 * Normalize user input into a bare, lowercase domain:
 * strips scheme, path, query, leading "www.", trailing dots, and whitespace.
 * Returns null if nothing usable remains.
 */
export function normalizeDomain(input: string): string | null {
  if (!input) return null;
  let value = input.trim().toLowerCase();
  if (!value) return null;

  // Drop scheme and everything after the authority.
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  value = value.split(/[/?#]/)[0];
  // Drop userinfo and port.
  value = value.split("@").pop() ?? value;
  value = value.split(":")[0];
  value = value.replace(/^www\./, "").replace(/\.+$/, "");

  return value || null;
}

/** True when `domain` is a syntactically valid registrable domain. */
export function isValidDomain(domain: string): boolean {
  if (domain.length > 253) return false;
  return DOMAIN_RE.test(domain);
}

/** The TLD (last label) of a domain, lowercased. */
export function tldOf(domain: string): string {
  const parts = domain.split(".");
  return parts[parts.length - 1];
}

/**
 * Turn a bare label into a domain by appending a TLD.
 * `base` is stripped of anything that isn't a domain label character.
 */
export function toDomain(base: string, tld: string): string {
  const name = base
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/[^a-z0-9-]/g, "");
  const ext = tld.trim().toLowerCase().replace(/^\.+/, "");
  return `${name}.${ext}`;
}
