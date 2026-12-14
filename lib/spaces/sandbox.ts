// SANDBOX SPACES (owner 2026-12-14, team onboarding): each teammate practices in ONE private Space of their
// own, spaces.is_sandbox = true (migration 20270349900000). A sandbox is never public, never counted, never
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
