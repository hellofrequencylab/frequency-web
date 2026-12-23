// Referral program analytics — the funnel and the people driving it. Reads the
// records the referral system writes: profiles.referred_by_profile_id (attributed
// signups), reward_grants `referral.activated:<id>` (the referrer payout, written by
// lib/qr/referral.releaseReferralReward once the referred member activates), and the
// invite_accepted zap_transactions (zaps paid). Server-only. A failed read throws (LIVE-4815).

import { createAdminClient } from '@/lib/supabase/admin'
import { answered, wholeRead } from '@/lib/analytics/whole-read'

export interface ReferrerRow {
  profileId: string
  name: string
  handle: string
  avatarUrl: string | null
  signups: number
  activated: number
  zaps: number
}

interface ReferralActivityRow {
  id: string
  name: string
  handle: string
  at: string | null
}

interface ReferralStats {
  signups: number
  activated: number
  pending: number
  zapsPaid: number
  conversionPct: number | null
  topReferrers: ReferrerRow[]
  recent: ReferralActivityRow[]
}

export async function getReferralStats(): Promise<ReferralStats> {
  const db = createAdminClient()

  const [referred, grants, zaps] = await Promise.all([
    wholeRead<{ referred_by_profile_id: string }>('referred sign-ups', (a, b) =>
      db.from('profiles').select('referred_by_profile_id').not('referred_by_profile_id', 'is', null).order('id').range(a, b),
    ),
    wholeRead<{ profile_id: string; granted_at: string | null }>('referral rewards', (a, b) =>
      db
        .from('reward_grants')
        .select('profile_id, granted_at')
        .like('rule_key', 'referral.activated:%')
        .order('granted_at', { ascending: false })
        .order('id')
        .range(a, b),
    ),
    wholeRead<{ profile_id: string; amount: number }>('referral Zaps', (a, b) =>
      db.from('zap_transactions').select('profile_id, amount').eq('action_type', 'invite_accepted').order('id').range(a, b),
    ),
  ])

  // Attributed signups, per referrer.
  const signupsBy = new Map<string, number>()
  for (const r of referred) signupsBy.set(r.referred_by_profile_id, (signupsBy.get(r.referred_by_profile_id) ?? 0) + 1)
  const signups = referred.length

  // Activated (the referrer was paid), per referrer.
  const activatedBy = new Map<string, number>()
  for (const g of grants) activatedBy.set(g.profile_id, (activatedBy.get(g.profile_id) ?? 0) + 1)
  const activated = grants.length

  // Zaps paid to referrers, per referrer.
  const zapsBy = new Map<string, number>()
  let zapsPaid = 0
  for (const z of zaps) {
    zapsBy.set(z.profile_id, (zapsBy.get(z.profile_id) ?? 0) + (z.amount ?? 0))
    zapsPaid += z.amount ?? 0
  }

  // Names for everyone who appears in any tally.
  const ids = new Set<string>([...signupsBy.keys(), ...activatedBy.keys(), ...zapsBy.keys()])
  const names = new Map<string, { name: string; handle: string; avatar: string | null }>()
  // Ids ride in the request address, so a hundred at a time.
  const all = [...ids]
  for (let i = 0; i < all.length; i += 100) {
    const people = answered<{ id: string; display_name: string | null; handle: string; avatar_url: string | null }[] | null>(
      'the referrers', await db.from('profiles').select('id, display_name, handle, avatar_url').in('id', all.slice(i, i + 100)),
    )
    for (const p of people ?? []) names.set(p.id, { name: p.display_name ?? 'Member', handle: p.handle, avatar: p.avatar_url })
  }

  const topReferrers: ReferrerRow[] = [...ids]
    .map((id) => ({
      profileId: id,
      name: names.get(id)?.name ?? 'Member',
      handle: names.get(id)?.handle ?? '',
      avatarUrl: names.get(id)?.avatar ?? null,
      signups: signupsBy.get(id) ?? 0,
      activated: activatedBy.get(id) ?? 0,
      zaps: zapsBy.get(id) ?? 0,
    }))
    .sort((a, b) => b.activated - a.activated || b.signups - a.signups || b.zaps - a.zaps)
    .slice(0, 12)

  const recent: ReferralActivityRow[] = grants.slice(0, 10).map((g, i) => ({
    id: `${g.profile_id}:${g.granted_at ?? i}`,
    name: names.get(g.profile_id)?.name ?? 'Member',
    handle: names.get(g.profile_id)?.handle ?? '',
    at: g.granted_at,
  }))

  return {
    signups,
    activated,
    pending: Math.max(0, signups - activated),
    zapsPaid,
    conversionPct: signups > 0 ? Math.round((activated / signups) * 100) : null,
    topReferrers,
    recent,
  }
}
