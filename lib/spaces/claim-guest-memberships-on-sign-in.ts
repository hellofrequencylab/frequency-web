import { syncTierCircleAccess } from '@/lib/spaces/tier-circle'

// CLAIM-ON-SIGN-IN, THE MEMBERSHIP LEG (LIVE-3880). A membership bought on a Space website with an email alone sits in
// space_guest_memberships until its buyer signs in with that address proven. `claim_guest_memberships()` turns each
// such row into an active space_memberships row and returns the (space, tier) pairs it claimed; this leg then grants
// each tier's linked Circle (ADR-859), which is app-side.
//
// 🔴 THE SESSION CLIENT, NEVER THE ADMIN ONE: the RPC proves ownership with auth.uid(), which is null under the service
// role, so the bypass would claim nothing and report a healthy empty result (the trap the ticket leg documents).
// Best-effort and silent: a claim is bookkeeping, never a blocker on signing in, and the next sign-in retries.

export type MembershipSessionClient = {
  rpc: (fn: string, args?: Record<string, unknown>) => Promise<{ data?: unknown; error?: { message?: string } | null } | null | void>
}

export async function claimGuestMembershipsOnSignIn(session: MembershipSessionClient, profileId: string): Promise<void> {
  try {
    const result = await session.rpc('claim_guest_memberships')
    const error = result && typeof result === 'object' && 'error' in result ? result.error : null
    if (error) {
      console.error('[guest-membership-claim] claim_guest_memberships failed', { message: error.message })
      return
    }
    const rows = result && typeof result === 'object' && Array.isArray((result as { data?: unknown }).data) ? ((result as { data: unknown[] }).data) : []
    for (const r of rows) {
      const row = r as { space_id?: unknown; tier_id?: unknown }
      if (typeof row.space_id !== 'string' || typeof row.tier_id !== 'string') continue
      await syncTierCircleAccess({ spaceId: row.space_id, profileId, tierId: row.tier_id, action: 'grant' })
    }
  } catch (e) {
    console.error('[guest-membership-claim] claim_guest_memberships threw', { error: e instanceof Error ? e.message : String(e) })
  }
}
