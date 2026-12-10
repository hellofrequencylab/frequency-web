// THE ADMIN ACTIVITY FEED (LIVE-3450): what is happening on the site, newest first, in one list.
//
// Owner ask 2026-12-10: "an admin activity feed that shows what's going on with site activity. Highlight
// any sales and new content creation." There is no single activity table to read: engagement_events is an
// analytics stream (landings, scans) that misses most member actions, and the audit log is staff actions
// only. So this reads the tables that ARE the truth for each kind of thing, in parallel, inside one window:
//
//   sales    event_tickets (succeeded), commerce_orders (paid), space_donations (succeeded), and the
//            webhook's commerce.purchase conversion for every other paid Checkout Session (Space plans,
//            memberships), the one writer that sees them all.
//   content  new Spaces, Circles, events (series roots only), products, courses (journey_plans), posts and
//            replies, and website / Spotlight publishes (engagement_events).
//   people   sign-ups, RSVPs, Circle joins, Space follows, course enrollments, bookings.
//
// Every row names the thing it is about and links to it, and to the person who did it. Read-only,
// staff-only (the page gates before calling), server-only. FAIL-SOFT per source: an unreadable table gives
// no rows and is named in `unreadable`, so a partial feed is never passed off as the whole one.
// No persona, practice or wellness data is read here, and nothing leaves the server.

import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { hostingSpaceId } from '@/lib/events/belonging'
import { loadRootSpaceId } from '@/lib/spaces/store'

export type ActivityKind = 'sale' | 'content' | 'people'

export type ActivityIcon =
  | 'ticket'
  | 'order'
  | 'gift'
  | 'plan'
  | 'space'
  | 'circle'
  | 'event'
  | 'product'
  | 'course'
  | 'post'
  | 'reply'
  | 'website'
  | 'signup'
  | 'rsvp'
  | 'join'
  | 'follow'
  | 'enroll'
  | 'booking'

export interface ActivityLink {
  label: string
  href: string | null
  /** The profile id behind a person link, so bulk writes can be told apart from member actions. */
  id?: string
}

export interface ActivityItem {
  id: string
  at: string
  kind: ActivityKind
  icon: ActivityIcon
  /** Who did it (null when nobody is on record, e.g. a webhook-only sale). */
  actor: ActivityLink | null
  /** The verb phrase between the actor and the subject: "bought 2 tickets to". */
  verb: string
  /** The thing it is about. */
  subject: ActivityLink | null
  /** Where it happened, when that is not the subject itself. */
  where: ActivityLink | null
  amountCents: number | null
  /** A quiet qualifier: "Draft", "Guest", "Unlisted". */
  note: string | null
}

interface ActivityFeed {
  items: ActivityItem[]
  unreadable: string[]
  since: string
}

/** The windows the page offers, in days. */
const ACTIVITY_WINDOWS = [1, 7, 30] as const
type ActivityWindow = (typeof ACTIVITY_WINDOWS)[number]

/** Parse ?days= into one of the offered windows (default 7). PURE. */
export function activityWindow(raw: string | null | undefined): ActivityWindow {
  const n = Number(raw)
  return (ACTIVITY_WINDOWS as readonly number[]).includes(n) ? (n as ActivityWindow) : 7
}

/** Parse ?show= into a kind filter (null = everything). PURE. */
export function activityFilter(raw: string | null | undefined): ActivityKind | null {
  return raw === 'sale' || raw === 'content' || raw === 'people' ? raw : null
}

// What a non-specific commerce.purchase kind reads as. Tickets, shop orders and donations come from their
// own tables (richer rows), so the conversion rows for those kinds are skipped to avoid a double count.
const PURCHASE_FROM_OWN_TABLE = new Set(['ticket', 'commerce_order', 'donation', 'space_donation'])
const PURCHASE_LABEL: Record<string, string> = {
  space_plan: 'a Space plan',
  member_subscription: 'a membership',
  space_membership: 'a Space membership',
  journey: 'a course',
  course: 'a course',
  tip: 'a tip',
  booking: 'a booking',
}

/** The words for a paid Checkout Session kind. PURE. */
export function purchaseLabel(kind: string | null | undefined): string {
  const k = (kind ?? '').trim()
  if (PURCHASE_LABEL[k]) return PURCHASE_LABEL[k]
  return k ? `a ${k.replace(/_/g, ' ')}` : 'something'
}

/** First words of a post, on one line, for the feed. PURE. */
export function snippetOf(body: string | null | undefined, max = 90): string | null {
  const flat = (body ?? '').replace(/\s+/g, ' ').trim()
  if (!flat) return null
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

/**
 * Mark rows that a script or a SQL batch wrote, not the person named on them. One person cannot
 * join three Circles in the same microsecond: rows of one kind for one actor sharing an exact
 * timestamp came from one transaction (a staff fix, an import, a bulk move), so each gets the
 * "Bulk change" note. Sales are never marked: a paid checkout is a real sale whoever wrote it. PURE.
 */
export function markBulkWrites(items: ActivityItem[]): ActivityItem[] {
  const counts = new Map<string, number>()
  const key = (i: ActivityItem) => (i.actor?.id ? `${i.icon}|${i.actor.id}|${i.at}` : null)
  for (const i of items) {
    const k = key(i)
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return items.map((i) => {
    const k = key(i)
    if (i.kind === 'sale' || !k || (counts.get(k) ?? 0) < 2) return i
    return { ...i, note: i.note ? `${i.note}, bulk change` : 'Bulk change' }
  })
}

/** Newest first, a stable tiebreak, at most `limit`, optionally one kind. PURE. */
export function mergeActivity(items: ActivityItem[], filter: ActivityKind | null, limit: number): ActivityItem[] {
  return items
    .filter((i) => !filter || i.kind === filter)
    .sort((a, b) => (a.at === b.at ? a.id.localeCompare(b.id) : a.at < b.at ? 1 : -1))
    .slice(0, limit)
}

type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

const PER_SOURCE = 80

type Lookups = {
  people: Map<string, { name: string; handle: string | null }>
  spaces: Map<string, { name: string; slug: string }>
  events: Map<string, { title: string; slug: string | null }>
  circles: Map<string, { name: string; slug: string }>
  courses: Map<string, { title: string; slug: string }>
}

function personLink(l: Lookups, id: string | null, fallback?: string | null): ActivityLink | null {
  const p = id ? l.people.get(id) : undefined
  if (p) return { label: p.name, href: p.handle ? `/people/${p.handle}` : null, id: id ?? undefined }
  return fallback ? { label: fallback, href: null } : id ? { label: 'A member', href: null } : null
}
function spaceLink(l: Lookups, id: string | null): ActivityLink | null {
  const s = id ? l.spaces.get(id) : undefined
  return s ? { label: s.name, href: `/spaces/${s.slug}` } : null
}
function eventLink(l: Lookups, id: string | null): ActivityLink | null {
  const e = id ? l.events.get(id) : undefined
  return e ? { label: e.title, href: e.slug ? `/events/${e.slug}` : null } : null
}
function circleLink(l: Lookups, id: string | null): ActivityLink | null {
  const c = id ? l.circles.get(id) : undefined
  return c ? { label: c.name, href: `/circles/${c.slug}` } : null
}
function courseLink(l: Lookups, id: string | null): ActivityLink | null {
  const c = id ? l.courses.get(id) : undefined
  return c ? { label: c.title, href: `/journeys/${c.slug}` } : null
}

/** The admin activity feed for the last `days` days. Server-only; the caller has gated on staff. */
export async function loadActivityFeed(opts: { days: ActivityWindow; filter: ActivityKind | null; limit?: number }): Promise<ActivityFeed> {
  const db: SupabaseClient = createAdminClient()
  const since = new Date(Date.now() - opts.days * 24 * 60 * 60 * 1000).toISOString()
  const rootSpaceId = await loadRootSpaceId().catch(() => null)
  // The Space that hosts an event, root excluded (LIVE-075: every event inherits the root tenant).
  const eventSpace = (r: Row) => hostingSpaceId({ hostSpaceId: str(r.host_space_id), spaceId: str(r.space_id) }, rootSpaceId)
  const unreadable: string[] = []

  async function read(name: string, run: () => PromiseLike<{ data: unknown; error: unknown }>): Promise<Row[]> {
    try {
      const { data, error } = await run()
      if (error) {
        unreadable.push(name)
        return []
      }
      return (data as Row[] | null) ?? []
    } catch {
      unreadable.push(name)
      return []
    }
  }

  const [
    signups,
    rsvps,
    joins,
    follows,
    posts,
    spaces,
    circles,
    events,
    products,
    courses,
    enrollments,
    bookings,
    tickets,
    orders,
    donations,
    conversions,
  ] = await Promise.all([
    read('profiles', () => db.from('profiles').select('id, display_name, handle, created_at').eq('is_system', false).gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('event_rsvps', () => db.from('event_rsvps').select('id, event_id, profile_id, guest_name, plus_ones, created_at').eq('status', 'going').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('memberships', () => db.from('memberships').select('id, circle_id, profile_id, volunteer_role, joined_at').gte('joined_at', since).order('joined_at', { ascending: false }).limit(PER_SOURCE)),
    read('space_follows', () => db.from('space_follows').select('id, space_id, follower_profile_id, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('posts', () => db.from('posts').select('id, author_id, parent_id, body, post_type, scope_circle_id, scope_event_id, scope_space_id, created_at').is('hidden_at', null).neq('post_type', 'system').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('spaces', () => db.from('spaces').select('id, name, slug, owner_profile_id, plan, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('circles', () => db.from('circles').select('id, name, slug, host_id, space_id, status, unlisted, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('events', () => db.from('events').select('id, title, slug, host_id, posted_by_profile_id, space_id, host_space_id, status, visibility, source, created_at').is('parent_event_id', null).is('removed_at', null).gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('commerce_products', () => db.from('commerce_products').select('id, title, owner_profile_id, owner_space_id, product_kind, price_cents, status, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('journey_plans', () => db.from('journey_plans').select('id, title, slug, author_id, space_id, visibility, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('journey_enrollments', () => db.from('journey_enrollments').select('id, profile_id, plan_id, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('space_bookings', () => db.from('space_bookings').select('id, space_id, member_profile_id, guest_name, status, starts_at, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
    read('event_tickets', () => db.from('event_tickets').select('id, event_id, buyer_profile_id, qty, amount_cents, guest_email, stripe_payment_intent_id, succeeded_at').eq('status', 'succeeded').gte('succeeded_at', since).order('succeeded_at', { ascending: false }).limit(PER_SOURCE)),
    read('commerce_orders', () => db.from('commerce_orders').select('id, buyer_profile_id, owner_space_id, amount_cents, stripe_payment_intent_id, paid_at, commerce_order_items(title, product_id, qty)').not('paid_at', 'is', null).is('refunded_at', null).gte('paid_at', since).order('paid_at', { ascending: false }).limit(PER_SOURCE)),
    read('space_donations', () => db.from('space_donations').select('id, space_id, donor_profile_id, amount_cents, stripe_payment_intent_id, succeeded_at').eq('status', 'succeeded').gte('succeeded_at', since).order('succeeded_at', { ascending: false }).limit(PER_SOURCE)),
    read('engagement_events', () => db.from('engagement_events').select('id, event_type, actor_profile_id, context, created_at').in('event_type', ['commerce.purchase', 'space.website_published', 'space.spotlight_published']).gte('created_at', since).order('created_at', { ascending: false }).limit(PER_SOURCE)),
  ])

  // ── One batched lookup per entity type, so every row can name and link its people and places ──
  const ids = { people: new Set<string>(), spaces: new Set<string>(), events: new Set<string>(), circles: new Set<string>(), courses: new Set<string>() }
  const add = (set: Set<string>, v: unknown) => { const s = str(v); if (s) set.add(s) }
  for (const r of rsvps) { add(ids.events, r.event_id); add(ids.people, r.profile_id) }
  for (const r of joins) { add(ids.circles, r.circle_id); add(ids.people, r.profile_id) }
  for (const r of follows) { add(ids.spaces, r.space_id); add(ids.people, r.follower_profile_id) }
  for (const r of posts) { add(ids.people, r.author_id); add(ids.circles, r.scope_circle_id); add(ids.events, r.scope_event_id); add(ids.spaces, r.scope_space_id) }
  for (const r of spaces) add(ids.people, r.owner_profile_id)
  for (const r of circles) { add(ids.people, r.host_id); add(ids.spaces, r.space_id) }
  for (const r of events) { add(ids.people, r.posted_by_profile_id ?? r.host_id); add(ids.spaces, eventSpace(r)) }
  for (const r of products) { add(ids.people, r.owner_profile_id); add(ids.spaces, r.owner_space_id) }
  for (const r of courses) { add(ids.people, r.author_id); add(ids.spaces, r.space_id) }
  for (const r of enrollments) { add(ids.people, r.profile_id); add(ids.courses, r.plan_id) }
  for (const r of bookings) { add(ids.people, r.member_profile_id); add(ids.spaces, r.space_id) }
  for (const r of tickets) { add(ids.people, r.buyer_profile_id); add(ids.events, r.event_id) }
  for (const r of orders) { add(ids.people, r.buyer_profile_id); add(ids.spaces, r.owner_space_id) }
  for (const r of donations) { add(ids.people, r.donor_profile_id); add(ids.spaces, r.space_id) }
  for (const r of conversions) {
    add(ids.people, r.actor_profile_id)
    const ctx = (r.context ?? {}) as Row
    add(ids.spaces, ctx.spaceId ?? ctx.space_id)
  }
  // Rows that are themselves the entity need no second read.
  for (const r of signups) ids.people.delete(String(r.id))

  // A paid Space plan's conversion carries no Space (its client_reference_id is the Space, which the
  // conversion drops). The webhook stamps spaces.last_plan_event_at in the same pass, so a Space whose
  // plan moved within minutes of the sale is the one that bought it.
  const planSales = conversions.filter((r) => r.event_type === 'commerce.purchase' && ((r.context ?? {}) as Row).kind === 'space_plan')
  const planSpaces = await read('spaces (plan)', () =>
    planSales.length === 0
      ? Promise.resolve({ data: [], error: null })
      : db.from('spaces').select('id, name, slug, owner_profile_id, last_plan_event_at').gte('last_plan_event_at', new Date(Date.parse(since) - 60 * 60 * 1000).toISOString()).limit(200),
  )
  for (const s of planSpaces) add(ids.people, s.owner_profile_id)

  const lookups: Lookups = { people: new Map(), spaces: new Map(), events: new Map(), circles: new Map(), courses: new Map() }
  for (const r of signups) lookups.people.set(String(r.id), { name: str(r.display_name) ?? 'A new member', handle: str(r.handle) })
  for (const r of spaces) lookups.spaces.set(String(r.id), { name: str(r.name) ?? 'A Space', slug: String(r.slug) })
  for (const r of planSpaces) lookups.spaces.set(String(r.id), { name: str(r.name) ?? 'A Space', slug: String(r.slug) })
  for (const r of events) lookups.events.set(String(r.id), { title: str(r.title) ?? 'An event', slug: str(r.slug) })
  for (const r of circles) lookups.circles.set(String(r.id), { name: str(r.name) ?? 'A Circle', slug: String(r.slug) })
  for (const r of courses) lookups.courses.set(String(r.id), { title: str(r.title) ?? 'A course', slug: String(r.slug) })
  const missing = <K>(set: Set<string>, map: Map<string, K>) => [...set].filter((id) => !map.has(id))

  const [pRows, sRows, eRows, cRows, jRows] = await Promise.all([
    read('profiles (names)', () => { const m = missing(ids.people, lookups.people); return m.length ? db.from('profiles').select('id, display_name, handle').in('id', m) : Promise.resolve({ data: [], error: null }) }),
    read('spaces (names)', () => { const m = missing(ids.spaces, lookups.spaces); return m.length ? db.from('spaces').select('id, name, slug').in('id', m) : Promise.resolve({ data: [], error: null }) }),
    read('events (names)', () => { const m = missing(ids.events, lookups.events); return m.length ? db.from('events').select('id, title, slug').in('id', m) : Promise.resolve({ data: [], error: null }) }),
    read('circles (names)', () => { const m = missing(ids.circles, lookups.circles); return m.length ? db.from('circles').select('id, name, slug').in('id', m) : Promise.resolve({ data: [], error: null }) }),
    read('journey_plans (names)', () => { const m = missing(ids.courses, lookups.courses); return m.length ? db.from('journey_plans').select('id, title, slug').in('id', m) : Promise.resolve({ data: [], error: null }) }),
  ])
  for (const r of pRows) lookups.people.set(String(r.id), { name: str(r.display_name) ?? 'A member', handle: str(r.handle) })
  for (const r of sRows) lookups.spaces.set(String(r.id), { name: str(r.name) ?? 'A Space', slug: String(r.slug) })
  for (const r of eRows) lookups.events.set(String(r.id), { title: str(r.title) ?? 'An event', slug: str(r.slug) })
  for (const r of cRows) lookups.circles.set(String(r.id), { name: str(r.name) ?? 'A Circle', slug: String(r.slug) })
  for (const r of jRows) lookups.courses.set(String(r.id), { title: str(r.title) ?? 'A course', slug: String(r.slug) })

  // The root tenant is stamped on content by default and names nothing a person chose, so it is never a "where".
  if (rootSpaceId) lookups.spaces.delete(rootSpaceId)
  const L = lookups
  const items: ActivityItem[] = []
  const push = (i: Omit<ActivityItem, 'where' | 'amountCents' | 'note'> & Partial<ActivityItem>) =>
    items.push({ where: null, amountCents: null, note: null, ...i })
  const paymentHref = (pi: unknown) => (str(pi) ? `/admin/payments?q=${encodeURIComponent(String(pi))}` : '/admin/payments')

  // ── Sales ──
  for (const r of tickets) {
    const qty = num(r.qty) ?? 1
    push({
      id: `ticket:${r.id}`, at: String(r.succeeded_at), kind: 'sale', icon: 'ticket',
      actor: personLink(L, str(r.buyer_profile_id), str(r.guest_email) ? 'A guest' : null),
      verb: qty > 1 ? `bought ${qty} tickets to` : 'bought a ticket to',
      subject: eventLink(L, str(r.event_id)),
      where: { label: 'Payment', href: paymentHref(r.stripe_payment_intent_id) },
      amountCents: num(r.amount_cents),
    })
  }
  for (const r of orders) {
    const lines = (Array.isArray(r.commerce_order_items) ? r.commerce_order_items : []) as Row[]
    const first = lines[0]
    const more = lines.length > 1 ? ` and ${lines.length - 1} more` : ''
    push({
      id: `order:${r.id}`, at: String(r.paid_at), kind: 'sale', icon: 'order',
      actor: personLink(L, str(r.buyer_profile_id), 'A guest'),
      verb: 'bought',
      subject: first ? { label: `${str(first.title) ?? 'an item'}${more}`, href: str(first.product_id) ? `/market/${first.product_id}` : null } : { label: 'an order', href: '/admin/marketplace/orders' },
      where: spaceLink(L, str(r.owner_space_id)) ?? { label: 'Payment', href: paymentHref(r.stripe_payment_intent_id) },
      amountCents: num(r.amount_cents),
    })
  }
  for (const r of donations) {
    push({
      id: `donation:${r.id}`, at: String(r.succeeded_at), kind: 'sale', icon: 'gift',
      actor: personLink(L, str(r.donor_profile_id), 'Someone'),
      verb: 'gave to',
      subject: spaceLink(L, str(r.space_id)),
      where: { label: 'Payment', href: paymentHref(r.stripe_payment_intent_id) },
      amountCents: num(r.amount_cents),
    })
  }
  for (const r of conversions) {
    const ctx = (r.context ?? {}) as Row
    if (r.event_type === 'commerce.purchase') {
      const kind = str(ctx.kind)
      if (kind && PURCHASE_FROM_OWN_TABLE.has(kind)) continue
      const at = String(r.created_at)
      let space = spaceLink(L, str(ctx.spaceId ?? ctx.space_id))
      let actor = personLink(L, str(r.actor_profile_id))
      if (kind === 'space_plan' && !space) {
        const t = Date.parse(at)
        const match = planSpaces
          .map((s) => ({ s, d: Math.abs(Date.parse(String(s.last_plan_event_at)) - t) }))
          .filter((x) => x.d <= 15 * 60 * 1000)
          .sort((a, b) => a.d - b.d)[0]
        if (match) {
          space = spaceLink(L, String(match.s.id))
          actor = actor ?? personLink(L, str(match.s.owner_profile_id))
        }
      }
      const value = num(ctx.value)
      push({
        id: `purchase:${r.id}`, at, kind: 'sale', icon: 'plan',
        actor: actor ?? { label: 'Someone', href: null },
        verb: `paid for ${purchaseLabel(kind)}`,
        subject: space ? { label: `for ${space.label}`, href: space.href } : null,
        where: { label: 'Payments', href: '/admin/payments' },
        amountCents: value === null ? null : Math.round(value * 100),
      })
    } else {
      const website = r.event_type === 'space.website_published'
      push({
        id: `publish:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'website',
        actor: personLink(L, str(r.actor_profile_id)),
        verb: website ? 'published the website for' : 'published the Spotlight for',
        subject: spaceLink(L, str(ctx.spaceId ?? ctx.space_id)),
      })
    }
  }

  // ── New content ──
  for (const r of spaces) {
    push({
      id: `space:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'space',
      actor: personLink(L, str(r.owner_profile_id)), verb: 'started the Space', subject: spaceLink(L, String(r.id)),
      note: str(r.plan) && r.plan !== 'free' ? `${String(r.plan).charAt(0).toUpperCase()}${String(r.plan).slice(1)} plan` : null,
    })
  }
  for (const r of circles) {
    push({
      id: `circle:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'circle',
      actor: personLink(L, str(r.host_id)), verb: 'started the Circle', subject: circleLink(L, String(r.id)),
      where: spaceLink(L, str(r.space_id)), note: r.status === 'draft' ? 'Draft' : r.status === 'archived' ? 'Archived' : r.unlisted ? 'Unlisted' : null,
    })
  }
  for (const r of events) {
    push({
      id: `event:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'event',
      actor: personLink(L, str(r.posted_by_profile_id ?? r.host_id)), verb: 'posted the event', subject: eventLink(L, String(r.id)),
      where: spaceLink(L, eventSpace(r)),
      note: r.source === 'poster_scan' ? 'Seeded' : r.status && r.status !== 'published' ? String(r.status).charAt(0).toUpperCase() + String(r.status).slice(1) : r.visibility && r.visibility !== 'public' ? String(r.visibility).charAt(0).toUpperCase() + String(r.visibility).slice(1) : null,
    })
  }
  for (const r of products) {
    push({
      id: `product:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'product',
      actor: personLink(L, str(r.owner_profile_id)), verb: 'listed', subject: { label: str(r.title) ?? 'a product', href: `/market/${r.id}` },
      where: spaceLink(L, str(r.owner_space_id)), amountCents: num(r.price_cents), note: r.status === 'archived' ? 'Archived' : null,
    })
  }
  for (const r of courses) {
    push({
      id: `course:${r.id}`, at: String(r.created_at), kind: 'content', icon: 'course',
      actor: personLink(L, str(r.author_id)), verb: 'created the course', subject: courseLink(L, String(r.id)),
      where: spaceLink(L, str(r.space_id)), note: r.visibility && r.visibility !== 'public' ? String(r.visibility).charAt(0).toUpperCase() + String(r.visibility).slice(1) : null,
    })
  }
  for (const r of posts) {
    const reply = !!str(r.parent_id)
    const anchor = reply ? str(r.parent_id) : String(r.id)
    const where = eventLink(L, str(r.scope_event_id)) ?? circleLink(L, str(r.scope_circle_id)) ?? spaceLink(L, str(r.scope_space_id))
    push({
      id: `post:${r.id}`, at: String(r.created_at), kind: 'content', icon: reply ? 'reply' : 'post',
      actor: personLink(L, str(r.author_id)), verb: reply ? 'replied' : r.post_type === 'announcement' ? 'posted an announcement' : 'posted',
      subject: { label: snippetOf(str(r.body)) ? `“${snippetOf(str(r.body))}”` : reply ? 'on a post' : 'a post', href: `/feed#post-${anchor}` }, where,
    })
  }

  // ── People ──
  for (const r of signups) {
    push({ id: `signup:${r.id}`, at: String(r.created_at), kind: 'people', icon: 'signup', actor: personLink(L, String(r.id)), verb: 'joined Frequency', subject: null })
  }
  for (const r of rsvps) {
    const plus = num(r.plus_ones) ?? 0
    push({
      id: `rsvp:${r.id}`, at: String(r.created_at), kind: 'people', icon: 'rsvp',
      actor: personLink(L, str(r.profile_id), str(r.guest_name) ?? 'A guest'), verb: plus > 0 ? `is going (+${plus}) to` : 'is going to', subject: eventLink(L, str(r.event_id)),
      note: str(r.profile_id) ? null : 'Guest',
    })
  }
  for (const r of joins) {
    push({ id: `join:${r.id}`, at: String(r.joined_at), kind: 'people', icon: 'join', actor: personLink(L, str(r.profile_id)), verb: r.volunteer_role === 'host' ? 'became host of the Circle' : 'joined the Circle', subject: circleLink(L, str(r.circle_id)) })
  }
  for (const r of follows) {
    push({ id: `follow:${r.id}`, at: String(r.created_at), kind: 'people', icon: 'follow', actor: personLink(L, str(r.follower_profile_id)), verb: 'followed', subject: spaceLink(L, str(r.space_id)) })
  }
  for (const r of enrollments) {
    push({ id: `enroll:${r.id}`, at: String(r.created_at), kind: 'people', icon: 'enroll', actor: personLink(L, str(r.profile_id)), verb: 'enrolled in', subject: courseLink(L, str(r.plan_id)) })
  }
  for (const r of bookings) {
    push({
      id: `booking:${r.id}`, at: String(r.created_at), kind: 'people', icon: 'booking',
      actor: personLink(L, str(r.member_profile_id), str(r.guest_name) ?? 'A guest'), verb: 'booked a time with', subject: spaceLink(L, str(r.space_id)),
      note: r.status === 'cancelled' ? 'Cancelled' : r.status === 'pending' ? 'Pending' : null,
    })
  }

  return { items: mergeActivity(markBulkWrites(items), opts.filter, opts.limit ?? 300), unreadable, since }
}
