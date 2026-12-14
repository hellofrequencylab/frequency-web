// SANDBOX SPACES (owner 2026-12-14, team onboarding): each teammate practices in ONE private Space of their
// own, spaces.is_sandbox = true (migration 20270349990000). A sandbox is never public, never counted, never
// emails anyone but its owner and never takes money. This is the one place that rule's vocabulary lives, so a
// read that must leave sandboxes out says so the same way everywhere. Pure, no IO, safe on client and server.

/** The column that marks a sandbox Space. */
export const SANDBOX_COLUMN = 'is_sandbox'

const SLUG_PREFIX = 'sandbox-'

/** A teammate's sandbox slug: `sandbox-<handle>`, lowercased, anything outside a-z 0-9 and hyphen dropped. */
export function sandboxSlug(handle: string): string {
  const clean = handle.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '')
  return `${SLUG_PREFIX}${clean || 'teammate'}`
}

/** True for a Space row that is a sandbox. A row read without the column is treated as a real Space. */
export function isSandboxRow(row: { is_sandbox?: boolean | null } | null | undefined): boolean {
  return row?.is_sandbox === true
}

/** Leave sandboxes out of a read of `spaces`: every public page and every count goes through this. */
export function withoutSandboxes<Q extends { eq(column: string, value: boolean): Q }>(query: Q): Q {
  return query.eq(SANDBOX_COLUMN, false)
}

/** What a person sees when something a sandbox never does is refused (checkout, Connect, a domain, a publish,
 *  calendar sync, Zoom, outreach). One sentence, plain, shown on every refusal. */
export const SANDBOX_OFF = 'This is a practice sandbox, so this stays off here. Everything else works.'

// RFC 2606 / RFC 6761 names that can never belong to a real person: the seeded fakes live on example.test.
const RESERVED_TLDS = ['test', 'example', 'invalid', 'localhost']
const RESERVED_DOMAINS = ['example.com', 'example.net', 'example.org']

/** True for an address on a reserved test domain (anything@example.test, @x.invalid, @example.com).
 *  Nothing is ever sent to one: a provider call would only bounce and cost the sending domain. */
export function isReservedTestAddress(email: string | null | undefined): boolean {
  const at = (email ?? '').trim().toLowerCase().lastIndexOf('@')
  if (at < 0) return false
  const domain = (email ?? '').trim().toLowerCase().slice(at + 1).replace(/\.+$/, '')
  if (!domain) return false
  if (RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`))) return true
  return RESERVED_TLDS.includes(domain.split('.').pop() ?? '')
}
