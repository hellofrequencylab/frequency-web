import 'server-only'

// THE ONE FUNNEL (LIVE-4520). Before this, five pages drew a member funnel, each with its own steps and
// filters. The Insights dashboard draws one: the last 30 Pacific days, real people only.
//
//   Visited      GA4 engaged sessions (lib/metrics/ga.ts)
//   Joined       accounts made by real people (lib/metrics/people.ts)
//   First step   of those, anyone with a going RSVP or a Space they own
//   Came back    of those who joined, anyone seen again a day or more after joining (profiles.last_seen_at)
//   Paid         of those who joined, anyone with a paid ticket, a paid checkout, or a Space on a subscription
//
// Visited counts visits and the rest count people, so the first drop is a rate of visits to accounts, and the
// dashboard says so. Every step is fail-safe: a source that does not answer is unknown, never zero.
//
// authz-delegated: server-only, service-role; callers are staff-gated admin pages.

import { createAdminClient } from '@/lib/supabase/admin'
import { requestNow } from '@/lib/ops/request-now'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dayInZone } from '@/lib/time/zone'
import { wholeRead } from '@/lib/analytics/whole-read'
import { CHANNEL_LABEL, isChannel } from '@/lib/attribution/channels'
import { addDays, dayStart, funnelSteps, type FunnelStep } from './core'
import { readGaTraffic } from './ga'
import { loadPeopleClasses } from './people'

export const FUNNEL_DAYS = 30
const DAY_MS = 86_400_000
const CHUNK = 150

function chunks<T>(list: T[], size = CHUNK): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

interface FunnelReading {
  from: string
  steps: FunnelStep[]
  /** Profile ids of real people who joined in the window (for the join sources). */
  joinedIds: string[]
}

export async function readFunnel(now: Date = requestNow()): Promise<FunnelReading> {
  const today = dayInZone(now, HOME_TZ)
  const startDay = addDays(today, -FUNNEL_DAYS)
  const from = dayStart(startDay).toISOString()
  const to = dayStart(today).toISOString()
  const db = createAdminClient()

  const visited = (async () => {
    const ga = await readGaTraffic()
    if (!ga) return null
    let total = 0
    for (let i = 0; i < FUNNEL_DAYS; i++) total += ga.engagedByDay.get(addDays(startDay, i)) ?? 0
    return total
  })()

  let joined: Array<{ id: string; created_at: string | null; last_seen_at: string | null }> | null = null
  try {
    const [profiles, people] = await Promise.all([
      wholeRead<{ id: string; created_at: string | null; last_seen_at: string | null }>('profiles', (a, b) =>
        db.from('profiles').select('id, created_at, last_seen_at').gte('created_at', from).lt('created_at', to).order('id').range(a, b)),
      loadPeopleClasses(),
    ])
    joined = profiles.filter((p) => people.byProfile.get(p.id) === 'real')
  } catch {
    joined = null
  }
  const ids = joined?.map((p) => p.id) ?? []

  const firstStep = (async (): Promise<number | null> => {
    if (!joined) return null
    if (!ids.length) return 0
    try {
      const reached = new Set<string>()
      for (const part of chunks(ids)) {
        const [rsvps, spaces] = await Promise.all([
          wholeRead<{ profile_id: string | null }>('RSVPs', (a, b) => db.from('event_rsvps').select('profile_id').in('profile_id', part).eq('status', 'going').order('id').range(a, b)),
          db.from('spaces').select('owner_profile_id').in('owner_profile_id', part),
        ])
        if (spaces.error) throw new Error('read failed')
        for (const r of rsvps) if (r.profile_id) reached.add(r.profile_id)
        for (const s of spaces.data ?? []) if (s.owner_profile_id) reached.add(s.owner_profile_id)
      }
      return reached.size
    } catch {
      return null
    }
  })()

  const cameBack = joined
    ? joined.filter((p) => p.last_seen_at && p.created_at && Date.parse(p.last_seen_at) - Date.parse(p.created_at) >= DAY_MS).length
    : null

  const paid = (async (): Promise<number | null> => {
    if (!joined) return null
    if (!ids.length) return 0
    try {
      const payers = new Set<string>()
      for (const part of chunks(ids)) {
        const [tickets, purchases, plans] = await Promise.all([
          wholeRead<{ buyer_profile_id: string | null }>('tickets', (a, b) => db.from('event_tickets').select('buyer_profile_id').in('buyer_profile_id', part).eq('status', 'succeeded').order('id').range(a, b)),
          wholeRead<{ actor_profile_id: string | null }>('purchases', (a, b) => db.from('engagement_events').select('actor_profile_id').in('actor_profile_id', part).eq('event_type', 'commerce.purchase').order('id').range(a, b)),
          db.from('spaces').select('owner_profile_id').in('owner_profile_id', part).not('stripe_subscription_id', 'is', null),
        ])
        if (plans.error) throw new Error('read failed')
        for (const t of tickets) if (t.buyer_profile_id) payers.add(t.buyer_profile_id)
        for (const e of purchases) if (e.actor_profile_id) payers.add(e.actor_profile_id)
        for (const s of plans.data ?? []) if (s.owner_profile_id) payers.add(s.owner_profile_id)
      }
      return payers.size
    } catch {
      return null
    }
  })()

  const [v, f, p] = await Promise.all([visited, firstStep, paid])
  return {
    from: startDay,
    joinedIds: ids,
    steps: funnelSteps([
      { key: 'visited', label: 'Visited', count: v },
      { key: 'joined', label: 'Joined', count: joined ? joined.length : null },
      { key: 'first_step', label: 'RSVPed or made a Space', count: f },
      { key: 'came_back', label: 'Came back a day later', count: cameBack },
      { key: 'paid', label: 'Paid', count: p },
    ]),
  }
}

interface JoinSourceRow {
  label: string
  members: number
}

/** Where the people who joined came from: their first-touch source tag (lib/attribution). */
export async function readJoinSources(joinedIds: string[]): Promise<{ rows: JoinSourceRow[]; untagged: number } | null> {
  if (!joinedIds.length) return { rows: [], untagged: 0 }
  try {
    const db = createAdminClient()
    const by = new Map<string, Set<string>>()
    for (const part of chunks(joinedIds)) {
      const { data, error } = await db.from('member_tags').select('profile_id, tag_key').in('profile_id', part).like('tag_key', 'source_%')
      if (error) throw new Error(error.message)
      for (const t of data ?? []) {
        const channel = String(t.tag_key).replace(/^source_/, '')
        const label = isChannel(channel) ? CHANNEL_LABEL[channel] : channel
        const set = by.get(label) ?? new Set<string>()
        set.add(t.profile_id)
        by.set(label, set)
      }
    }
    const tagged = new Set([...by.values()].flatMap((s) => [...s]))
    const rows = [...by.entries()].map(([label, s]) => ({ label, members: s.size })).sort((a, b) => b.members - a.members)
    return { rows, untagged: joinedIds.filter((id) => !tagged.has(id)).length }
  } catch {
    return null
  }
}
