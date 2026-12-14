// SANDBOX GUARDS, the server half (LIVE-3782). A sandbox Space (spaces.is_sandbox, lib/spaces/sandbox.ts) is a
// teammate's private practice copy of Frequency. The owner ruled on 2026-12-14 what it never does, and every
// refusal asks this one module:
//   - money: checkout on every Space checkout creator (tickets, shop, memberships, donations, the Space's own
//     plan, a domain purchase) refuses, so nothing ever charges a card;
//   - outside services: a custom domain, the free subdomain, Google Calendar sync and Zoom refuse;
//   - email: a Space campaign from a sandbox is delivered to the sandbox OWNER's own address only, and the
//     personal outreach lanes (Resend outreach domain and the Gmail inboxes) refuse it outright;
//   - analytics: an event that names a sandbox Space is dropped before it is recorded.
// Stripe Connect is account-level (one per person, lib/billing/connect.ts), not per Space, so there is no
// sandbox door into it: with checkout refused, a sandbox never reaches the owner's real payouts.
//
// A failed read answers "not a sandbox" on purpose. Every caller already reads the same row right after this
// and fails on its own when the database is down; the sandbox flag only ever narrows what a Space may do.

// Not marked server-only: the analytics recorder (lib/analytics/track.ts) is still reachable from a client
// graph, so the one server-only dependency (the account-email read) loads lazily where it is used.
import { createAdminClient } from '@/lib/supabase/admin'
import { SANDBOX_COLUMN, SANDBOX_OFF } from './sandbox'

// Being a sandbox is set once at creation and never flips back, so a short per-instance memo saves a read on
// the hot paths (analytics, a campaign drain) without ever being wrong for long.
const MEMO_MS = 5 * 60_000
const memo = new Map<string, { at: number; sandbox: boolean; owner: string | null }>()

async function readSandbox(spaceId: string): Promise<{ sandbox: boolean; owner: string | null }> {
  const hit = memo.get(spaceId)
  if (hit && Date.now() - hit.at < MEMO_MS) return hit
  try {
    const { data, error } = await createAdminClient()
      .from('spaces')
      .select(`owner_profile_id, ${SANDBOX_COLUMN}`)
      .eq('id', spaceId)
      .maybeSingle()
    if (error || !data) return { sandbox: false, owner: null }
    const row = data as { owner_profile_id?: string | null; is_sandbox?: boolean | null }
    const fresh = { at: Date.now(), sandbox: row.is_sandbox === true, owner: row.owner_profile_id ?? null }
    memo.set(spaceId, fresh)
    return fresh
  } catch {
    return { sandbox: false, owner: null }
  }
}

/** True when the Space is a teammate's sandbox. Never throws; a blank id or a failed read is false. */
export async function isSandboxSpace(spaceId: string | null | undefined): Promise<boolean> {
  if (typeof spaceId !== 'string' || !spaceId) return false
  return (await readSandbox(spaceId)).sandbox
}

/** The refusal sentence when the Space is a sandbox, else null. The one call every refused path makes. */
export async function sandboxRefusal(spaceId: string | null | undefined): Promise<string | null> {
  return (await isSandboxSpace(spaceId)) ? SANDBOX_OFF : null
}

/** sandboxRefusal for a Space named by its slug (a settings page that hands back a slug). Null for a real or
 *  unknown slug. */
export async function sandboxRefusalForSlug(slug: string | null | undefined): Promise<string | null> {
  if (typeof slug !== 'string' || !slug) return null
  try {
    const { data } = await createAdminClient().from('spaces').select('id').eq('slug', slug).maybeSingle()
    return sandboxRefusal((data as { id?: string } | null)?.id)
  } catch {
    return null
  }
}

/**
 * Where an email from this Space actually goes. A real Space: `to`, unchanged. A sandbox: its owner's own
 * account address, whoever it was written to. Null when a sandbox's owner has no readable address, and the
 * caller then sends nothing at all (never the original recipient).
 */
export async function sandboxDeliveryAddress(spaceId: string | null | undefined, to: string): Promise<string | null> {
  if (typeof spaceId !== 'string' || !spaceId) return to
  const { sandbox, owner } = await readSandbox(spaceId)
  if (!sandbox) return to
  if (!owner) return null
  const { profileAccountEmail } = await import('@/lib/profiles/account-email')
  return profileAccountEmail(owner)
}
