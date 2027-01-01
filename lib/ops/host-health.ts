// HOST HEALTH, THE READS (LIVE-3742): every host, and whether anyone is RSVPing to their events.
//
// The year-one goal is 20 outside hosts with weekly RSVPs. /admin/hosts lists every host and says who is
// getting RSVPs and who is at zero; loadHostHealthSummary() is the same numbers, small enough for a
// dashboard card. All the rules (who is a host, what is Frequency's own, what counts as an RSVP, what
// "weekly" means) live in host-health-core.ts, which is pure and tested. This file only reads.
//
// Read-only, staff-only (the page gates before calling), server-only, service-role because the page reads
// across every Space. events.location is never selected. FAIL-SOFT: when a table the numbers need cannot
// be read, the result is `available: false` with null numbers, never a made-up zero; a side read that
// fails (CRM links, sign-in emails) is named in `unreadable` and the rest still shows.

import 'server-only'
import { cache } from 'react'
import { createAdminClient } from '@/lib/supabase/admin'
import { isInternalAddress } from '@/lib/comms/internal-addresses'
import { HOUSE_SPACE_SLUG } from '@/lib/courses/tracks'
import { isPlatformAccount } from '@/lib/events/platform-credit'
import { loadRootSpaceId } from '@/lib/spaces/store'
import {
  HOSTS_HREF,
  WEEKLY_TARGET,
  buildHostHealth,
  type HostCrmIn,
  type HostHealthNumbers,
  type HostRow,
} from './host-health-core'

type Row = Record<string, unknown>
type Page = { data: Row[] | null; error: unknown }
type Query = {
  select: (cols: string) => Query
  eq: (k: string, v: unknown) => Query
  is: (k: string, v: null) => Query
  in: (k: string, v: string[]) => Query
  neq: (k: string, v: unknown) => Query
  not: (k: string, op: string, v: null) => Query
  order: (k: string, o: { ascending: boolean }) => Query
  range: (from: number, to: number) => PromiseLike<Page>
}
type Db = { from: (table: string) => Query }

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)

const PAGE = 1000
const MAX_PAGES = 20

/** Every row of a query, a page at a time (the API caps one answer at 1,000 rows). Throws on a failed read. */
async function all(build: () => Query): Promise<Row[]> {
  const out: Row[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await build().range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw error
    const rows = data ?? []
    out.push(...rows)
    if (rows.length < PAGE) break
  }
  return out
}

interface HostHealthPage {
  available: boolean
  rows: HostRow[]
  numbers: HostHealthNumbers | null
  /** Side reads that failed, in plain words. The numbers still stand without them. */
  unreadable: string[]
  generatedAt: string
}

interface HostHealthSummary {
  /** Outside hosts with at least one RSVP in 3 of the last 4 weeks. Null when not available. */
  outsideHostsWeekly: number | null
  outsideHostsWeeklyTarget: number
  /** Outside hosts with any RSVP made in the last 30 days. */
  hostsWithRsvps30d: number | null
  /** Outside hosts with events coming up and no RSVP on any of them. */
  hostsAtZero: number | null
  /** Outside hosts with no event coming up. */
  hostsNoUpcoming: number | null
  /** Every outside host. */
  outsideHosts: number | null
  /** Outside Spaces made in the last 30 days that have no event of any kind. */
  newSpacesNoEvent: number | null
  /** Published event dates no organizer has claimed. Not hosts. */
  unclaimedListingDates: number | null
  available: boolean
  href: string
}

/** The whole page: one row per host, worst first, and the top numbers. Cached per request. */
export const loadHostHealth = cache(async (): Promise<HostHealthPage> => {
  const generatedAt = new Date().toISOString()
  const off: HostHealthPage = { available: false, rows: [], numbers: null, unreadable: [], generatedAt }
  let db: Db
  try {
    db = createAdminClient() as unknown as Db
  } catch {
    return off
  }

  let spaces: Row[], events: Row[], rsvps: Row[], profiles: Row[]
  try {
    ;[spaces, events, rsvps, profiles] = await Promise.all([
      all(() => db.from('spaces').select('id, slug, name, brand_name, status, type, owner_profile_id, created_at, claim_token, claimed_at, is_sandbox').order('id', { ascending: true })),
      all(() => db.from('events').select('id, host_id, host_space_id, space_id, starts_at, status, is_cancelled, organizer_name').is('removed_at', null).order('id', { ascending: true })),
      all(() => db.from('event_rsvps').select('id, event_id, profile_id, guest_email, created_at, attended_at').eq('status', 'going').in('approval_status', ['none', 'approved']).order('id', { ascending: true })),
      all(() => db.from('profiles').select('id, auth_user_id, display_name, handle, last_seen_at, is_system, web_role').order('id', { ascending: true })),
    ])
  } catch {
    return off
  }
  // A teammate's practice sandbox is never counted (LIVE-3843): its Space, its events and its Circles drop out.
  const sandboxIds = new Set(spaces.filter((s) => s.is_sandbox === true).map((s) => String(s.id)))
  const inSandbox = (...ids: unknown[]) => ids.some((id) => typeof id === 'string' && sandboxIds.has(id))
  if (sandboxIds.size) {
    spaces = spaces.filter((s) => !inSandbox(s.id))
    events = events.filter((e) => !inSandbox(e.space_id, e.host_space_id))
    const kept = new Set(events.map((e) => String(e.id)))
    rsvps = rsvps.filter((r) => kept.has(String(r.event_id)))
  }

  const unreadable: string[] = []
  const side = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn()
    } catch {
      unreadable.push(label)
      return fallback
    }
  }

  const rootSpaceId = await loadRootSpaceId().catch(() => null)
  if (!rootSpaceId) unreadable.push('root Space')
  const [circles, team, emails] = await Promise.all([
    side('Circles', async () => (await all(() => db.from('circles').select('id, host_id, space_id, status').order('id', { ascending: true }))).filter((c) => !inSandbox(c.space_id)), [] as Row[]),
    side('the team list', () => all(() => db.from('team_members').select('id, profile_id, role').order('id', { ascending: true })), [] as Row[]),
    // Sign-in addresses, to tell our own test accounts apart (profiles never hold an email).
    side('sign-in emails (test accounts may be counted)', async () => {
      const admin = createAdminClient()
      const byAuthId = new Map<string, string>()
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE })
        if (error) throw error
        const users = data?.users ?? []
        for (const u of users) if (u.email) byAuthId.set(u.id, u.email)
        if (users.length < PAGE) break
      }
      return byAuthId
    }, new Map<string, string>()),
  ])

  // The two spanning staff tiers (lib/core/staff-roles.ts SUPER_STAFF_ROLES) are the team itself.
  const superStaff = new Set(team.filter((t) => t.role === 'owner' || t.role === 'admin').map((t) => str(t.profile_id)).filter((v): v is string => !!v))

  // CRM records on Frequency's own pipeline for the people behind the hosts.
  const crm = await side('CRM links', async (): Promise<HostCrmIn[]> => {
    if (!rootSpaceId) return []
    const [deals, contacts] = await Promise.all([
      all(() => db.from('crm_deals').select('id, profile_id, contact_id, status, created_at').eq('space_id', rootSpaceId).order('id', { ascending: true })),
      all(() => db.from('contacts').select('id, profile_id, created_at').eq('space_id', rootSpaceId).not('profile_id', 'is', null).order('id', { ascending: true })),
    ])
    const profileOfContact = new Map<string, string>()
    const out: HostCrmIn[] = []
    for (const c of contacts) {
      const id = str(c.id)
      const profileId = str(c.profile_id)
      if (!id || !profileId) continue
      profileOfContact.set(id, profileId)
      out.push({ profileId, kind: 'contact', id, open: false, createdAt: str(c.created_at) })
    }
    for (const d of deals) {
      const id = str(d.id)
      const profileId = str(d.profile_id) ?? profileOfContact.get(str(d.contact_id) ?? '') ?? null
      if (!id || !profileId) continue
      out.push({ profileId, kind: 'deal', id, open: d.status === 'open', createdAt: str(d.created_at) })
    }
    return out
  }, [])

  // Only opaque, request-local keys enter the math. A claimed guest can match a
  // member through the existing sign-in lookup. No address reaches the page.
  const byAddress = new Map<string, string>()
  for (const p of profiles) {
    const addr = emails.get(str(p.auth_user_id) ?? '')?.trim().toLowerCase()
    if (addr && typeof p.id === 'string') byAddress.set(addr, p.id)
  }
  const guestKeys = new Map<string, string>()
  const { rows, numbers } = buildHostHealth({
    now: Date.now(),
    rootSpaceId,
    houseSpaceSlugs: [HOUSE_SPACE_SLUG],
    spaces: spaces.flatMap((s) => {
      const id = str(s.id)
      const slug = str(s.slug)
      if (!id || !slug) return []
      return [{
        id, slug,
        name: str(s.brand_name) ?? str(s.name) ?? slug,
        status: str(s.status), type: str(s.type), ownerId: str(s.owner_profile_id), createdAt: str(s.created_at),
        awaitingClaim: !!str(s.claim_token) && !str(s.claimed_at),
      }]
    }),
    people: profiles.flatMap((p) => {
      const id = str(p.id)
      if (!id) return []
      const handle = str(p.handle)
      const staff = p.web_role === 'admin' || p.web_role === 'janitor' || superStaff.has(id)
      return [{
        id, handle,
        name: str(p.display_name) ?? (handle ? `@${handle}` : 'A member'),
        lastSeenAt: str(p.last_seen_at),
        platform: p.is_system === true || isPlatformAccount(handle),
        internal: staff || isInternalAddress(emails.get(str(p.auth_user_id) ?? '')),
      }]
    }),
    events: events.flatMap((e) => {
      const id = str(e.id)
      if (!id) return []
      return [{
        id, hostId: str(e.host_id), hostSpaceId: str(e.host_space_id), spaceId: str(e.space_id), startsAt: str(e.starts_at),
        status: str(e.status), cancelled: e.is_cancelled === true, organizerName: str(e.organizer_name),
      }]
    }),
    rsvps: rsvps.flatMap((r) => {
      const eventId = str(r.event_id)
      if (!eventId) return []
      const address = str(r.guest_email)?.trim().toLowerCase()
      const profileId = str(r.profile_id)
      const matchedId = profileId ?? (address ? byAddress.get(address) : undefined)
      if (address && !matchedId && !guestKeys.has(address)) guestKeys.set(address, `guest:${guestKeys.size}`)
      return [{
        eventId, profileId, matchedId,
        guestKey: address ? guestKeys.get(address) : undefined,
        guestInternal: isInternalAddress(address ?? null), createdAt: str(r.created_at), attendedAt: str(r.attended_at),
      }]
    }),
    circles: circles.map((c) => ({ hostId: str(c.host_id), spaceId: str(c.space_id), status: str(c.status) })),
    crm,
  })

  return { available: true, rows, numbers, unreadable, generatedAt }
})

/** The few numbers a dashboard card needs, and where the full list lives. Never a made-up zero. */
export async function loadHostHealthSummary(): Promise<HostHealthSummary> {
  const page = await loadHostHealth().catch(() => null)
  const n = page?.available ? page.numbers : null
  return {
    outsideHostsWeekly: n?.outsideHostsWeekly ?? null,
    outsideHostsWeeklyTarget: WEEKLY_TARGET,
    hostsWithRsvps30d: n?.hostsWithRsvps30d ?? null,
    hostsAtZero: n?.hostsAtZero ?? null,
    hostsNoUpcoming: n?.hostsNoUpcoming ?? null,
    outsideHosts: n?.outsideHosts ?? null,
    newSpacesNoEvent: n?.newSpacesNoEvent ?? null,
    unclaimedListingDates: n?.unclaimedDates ?? null,
    available: !!n,
    href: HOSTS_HREF,
  }
}
