// Server-only, read-only. Never take a Space id, audience or viewer id from a model argument.
import 'server-only'
import { collectPages, eventWindow } from './discovery-windows'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { ticketOnSale } from '@/lib/events/sales-window'
import { rsvpWindowStateFromDetails } from '@/lib/events/rsvp-window'
import { LISTABLE_CIRCLE_STATUS } from '@/lib/circles/visibility'
import { asEvidence, eventMatch, phrase, relevance, safeKey, type ReadContext } from './grounding'

function db(): SupabaseClient {
  return createAdminClient()
}

type Scoped = { space_id: string | null }
// Service reads bypass RLS. Restrict network results to active listed Spaces,
// and a scoped request to its already viewer-authorized, non-sandbox Space.
async function visibleRows<T extends Scoped>(rows: T[], spaceId: string | null): Promise<T[]> {
  const ids = [...new Set(rows.flatMap(row => row.space_id ? [row.space_id] : []))]
  if (!ids.length) return spaceId ? [] : rows.filter(row => row.space_id === null)
  let spaces = db().from('spaces').select('id').in('id', ids).eq('status', 'active').eq('is_sandbox', false)
  spaces = spaceId ? spaces.eq('id', spaceId) : spaces.eq('visibility', 'network')
  const { data, error } = await spaces
  if (error || !data) throw Error('Space visibility unavailable')
  const visible = new Set(data.map(s => s.id))
  return rows.filter(row => row.space_id ? visible.has(row.space_id) : !spaceId && row.space_id === null)
}

type Circle = Scoped & { name: string; slug: string; city: string | null; about: string | null; host_id: string | null }
async function circles(term: string, hosts: boolean, ctx: ReadContext, spaceId: string | null): Promise<string> {
  if (hosts && !ctx.profileId) return 'Please sign in to look for a host.'
  let q = db().from('circles').select('name,slug,city,about,space_id,host_id')
    .in('status', [...LISTABLE_CIRCLE_STATUS])
    // ADR-1015, axis 1. Service reads bypass RLS, so never name an unlisted Circle
    // or its host. A listed Circle can still require approval or payment to join.
    // Membership eligibility belongs to the separate join action (axis 2).
    .eq('unlisted', false)
  if (spaceId) q = q.eq('space_id', spaceId)
  if (hosts) q = q.not('host_id', 'is', null)
  const { data, error } = await q.order('member_count', { ascending: false }).limit(200)
  if (error || !data) throw Error('Circle lookup failed')
  const visible = await visibleRows(data as Circle[], spaceId)
  const matches = visible.filter(c => safeKey(c.slug)).map(c => {
    const details = [c.city, c.about].join(' ')
    const score = relevance(term, c.name, details)
    const relevantInterest = ctx.interests?.find(i => phrase(i) && relevance(phrase(i), c.name, details))
    return { c, score: score ? score + Number(!!relevantInterest) : 0 }
  }).filter(m => m.score).sort((a,b) => b.score - a.score).slice(0, 3)
  if (!matches.length) return 'No verified Circle match in this selection. Ask about a different interest.'
  if (hosts) {
    const ids = matches.flatMap(({ c }) => c.host_id ? [c.host_id] : [])
    const viewer = ctx.profileId
    if (!viewer || !ids.length) return 'No visible host verified. Do not guess a handle.'
    const [hosts, outgoing, incoming] = await Promise.all([
      db().from('profiles').select('id,display_name,handle').in('id', ids)
        .eq('is_active', true).eq('is_system', false).eq('ghost_mode', false).eq('discoverable_by', 'community'),
      db().from('blocked_users').select('blocked_id').eq('blocker_id', viewer).in('blocked_id', ids),
      db().from('blocked_users').select('blocker_id').eq('blocked_id', viewer).in('blocker_id', ids),
    ])
    if (hosts.error || !hosts.data || outgoing.error || !outgoing.data || incoming.error || !incoming.data)
      throw Error('Host lookup failed')
    const excluded = new Set([viewer, ...outgoing.data.map(b => b.blocked_id), ...incoming.data.map(b => b.blocker_id)])
    const profiles = hosts.data.filter(p => !excluded.has(p.id))
    const people = matches.flatMap(({ c }) => {
      const p = profiles.find(p => p.id === c.host_id)
      if (!p?.display_name || !p.handle || !/^[a-z0-9_]{1,30}$/i.test(p.handle)) return []
      ctx.cite?.({ label: p.display_name, href: '/people/' + p.handle })
      return [{ host: p.display_name, handle: p.handle, circle: c.name }]
    })
    return people.length ? asEvidence(people) : 'No visible host verified. Do not guess a handle.'
  }
  return asEvidence(matches.map(({ c }) => {
    ctx.cite?.({ label: c.name, href: '/discover/circles/' + c.slug })
    return { name: c.name, slug: c.slug, city: c.city, about: c.about?.slice(0, 170) }
  }))
}

type Practice = Scoped & { slug: string | null; id: string; title: string; summary: string | null; duration_min: number | null }
async function practices(args: Record<string, unknown>, ctx: ReadContext, spaceId: string | null): Promise<string> {
  const max = args.maxMinutes
  if (max != null && (typeof max !== 'number' || !Number.isInteger(max) || max < 1))
    return 'Ask how many minutes they have.'
  const topic = phrase(args.topic)
  const found = await collectPages(async (offset, size) => {
    let q = db().from('practices').select('id,slug,title,summary,duration_min,space_id')
      .eq('is_public', true).eq('status', 'approved')
    if (spaceId) q = q.eq('space_id', spaceId)
    if (typeof max === 'number') q = q.gt('duration_min', 0).lte('duration_min', max)
    q = q.order('created_at', { ascending: false }).order('id', { ascending: true })
    const { data, error } = await (offset ? q.range(offset, offset + size - 1) : q.limit(size))
    if (error || !data) throw Error('Practice lookup failed')
    const rows = await visibleRows(data as Practice[], spaceId)
    const matches = rows.map(p => ({ id: p.id, p, score: relevance(topic, p.title, p.summary ?? '') }))
      .filter(({ p, score }) => score && safeKey(p.slug || p.id))
    return { seen: data.length, matches }
  })
  const exact = (p: Practice) => Number(max != null && p.duration_min === max)
  const matches = found.sort((a, b) => b.score - a.score || exact(b.p) - exact(a.p)).slice(0, 3)
  if (!matches.length) return 'No verified practice in this selection fits. Ask before changing the requested duration or topic.'
  return asEvidence(matches.map(({ p }) => {
    ctx.cite?.({ label: p.title, href: '/discover/practices/' + (p.slug || p.id) })
    return { title: p.title, minutes: p.duration_min, summary: p.summary?.slice(0, 180) }
  }))
}

type Event = Scoped & {
  rsvpWindow: unknown; id: string; title: string; slug: string; starts_at: string; time_zone: string | null
  city: string | null; price_cents: number | null; capacity: number | null
}
type Candidate = { e: Event; date: NonNullable<ReturnType<typeof eventMatch>> }
async function eligibleEvents(candidates: Candidate[], freeOnly: boolean, now: Date) {
  const ids = candidates.map(({ e }) => e.id)
  // Only claim free if the flat price AND every active ticket tier confirm it.
  // Two bounded reads, even when every event has a capacity limit. A partial
  // RSVP result cannot establish whether any capped event still has seats.
  const capped = candidates.filter(({ e }) => e.capacity != null).map(({ e }) => e.id)
  const [tiers, seats] = await Promise.all([
    db().from('event_ticket_types')
      .select('event_id,pricing_mode,member_only,space_members_only,space_tier_id,quantity,sold,sales_start_at,sales_end_at,sales_starts_days_before', { count: 'exact' }).in('event_id', ids).eq('active', true).limit(500),
    capped.length ? db().from('event_rsvps').select('event_id', { count: 'exact' })
      .in('event_id', capped).eq('status', 'going').neq('approval_status', 'pending').limit(1000) : null,
  ])
  if (tiers.error || !tiers.data || tiers.count !== tiers.data.length) throw Error('Ticket information incomplete')
  const matches = []
  let uncertain = false
  for (const { e, date } of candidates) {
    // Mirror the public join door's membership, stock and sale gates without
    // performing any payment operations. Booking still rechecks at the door.
    const active = tiers.data.filter(t => t.event_id === e.id)
    if (active.length && !active.some(t =>
      !t.member_only && !t.space_members_only && t.space_tier_id == null &&
      (t.quantity == null || (t.sold ?? 0) < t.quantity) && ticketOnSale(t, new Date(date.order), now).open)) continue
    const free = (e.price_cents ?? 0) === 0 && active.every(t => t.pricing_mode === 'free')
    if (freeOnly && !free) continue
    if (e.capacity != null) {
      if (!seats?.data || seats.error || seats.count !== seats.data.length) {
        uncertain = true
        continue
      }
      if (seats.data.filter(r => r.event_id === e.id).length >= e.capacity) continue
    }
    matches.push({ id: e.id, e, date, free })
    if (matches.length === 3) break
  }
  return { matches, uncertain }
}

async function events(args: Record<string, unknown>, ctx: ReadContext, spaceId: string | null): Promise<string> {
  const now = new Date()
  const window = eventWindow(args, now)
  if (!window) return 'Ask for a valid local date and hour.'
  const town = phrase(args.town).toLowerCase()
  const topic = phrase(args.topic)
  let uncertain = false
  // Keep ticket requests within URL limits and cap fan-out even for sold-out catalogs.
  const batchSize = 32
  let remainingBatches = 3
  const found = await collectPages(async (offset, size) => {
    let q = db().from('events').select('id,title,slug,starts_at,time_zone,city,price_cents,capacity,space_id,rsvpWindow:details->rsvpWindow')
      .eq('visibility', 'public').eq('status', 'published').is('removed_at', null).eq('is_cancelled', false)
      .gte('starts_at', window.start)
    if (window.end) q = q.lt('starts_at', window.end)
    if (spaceId) q = q.eq('space_id', spaceId)
    if (town) q = q.ilike('city', town.replace(/[%_\\]/g, '\\$&'))
    q = q.order('starts_at').order('id', { ascending: true })
    const { data, error } = await (offset ? q.range(offset, offset + size - 1) : q.limit(size))
    if (error || !data) throw Error('Event lookup failed')
    const rows = await visibleRows(data as Event[], spaceId)
    const candidates = rows.flatMap(e => {
      if (!safeKey(e.slug) || !relevance(topic, e.title, '')) return []
      if (args.freeOnly && (e.price_cents ?? 0) !== 0) return []
      if (rsvpWindowStateFromDetails({ rsvpWindow: e.rsvpWindow }, e.time_zone, now) !== 'open') return []
      const date = eventMatch(e, args, now)
      return date ? [{ e, date }] : []
    }).sort((a, b) => a.date.order - b.date.order)
    const matches = []
    for (let i = 0; i < candidates.length && remainingBatches && matches.length < 3; i += batchSize) {
      remainingBatches--
      const batch = await eligibleEvents(candidates.slice(i, i + batchSize), !!args.freeOnly, now)
      uncertain ||= batch.uncertain
      matches.push(...batch.matches)
    }
    return { seen: remainingBatches ? data.length : 0, matches }
  })
  if (!found.length) return uncertain
    ? 'We cannot verify availability right now. Ask them to check the listing or try again.'
    : 'No verified upcoming event in this selection. Ask before broadening the search.'
  return asEvidence(found.sort((a, b) => a.date.order - b.date.order).slice(0, 3).map(({ e, date, free }) => {
    ctx.cite?.({ label: e.title, href: '/events/' + e.slug })
    return { title: e.title, city: e.city, day: date.day, time: date.time, zone: date.zone, price: free ? 'free' : 'check listing' }
  }))
}

export async function executeReadTool(tool: string, args: Record<string, unknown>, ctx: ReadContext = {}): Promise<string> {
  try {
    if (tool === 'search_help') {
      const { searchPublishedHelp } = await import('./grounding-help')
      return await searchPublishedHelp(phrase(args.query), ctx)
    }
    if (tool === 'draft_intro') {
      const handle = String(args.toHandle ?? '').trim().replace(/^@+/, '').toLowerCase()
      if (!/^[a-z0-9_]{1,30}$/.test(handle)) return 'Ask which person they want to meet. No introduction was posted or sent.'
      return 'Help them write their own introduction to @' + handle + '. Ask what they have in common, what they would like to ask, and which personal detail they are comfortable sharing. Ask one question at a time. Do not supply a finished message. They can write their hello at /feed. Nothing has been posted or sent.'
    }
    let spaceId: string | null = null
    if (ctx.space) {
      const { getVisibleSpaceBySlug } = await import('@/lib/spaces/store')
      const space = safeKey(ctx.space) && await getVisibleSpaceBySlug(ctx.space, ctx.profileId ?? null)
      if (!space) return 'Space unavailable. Do not substitute another Space.'
      spaceId = space.id
    }
    switch (tool) {
      case 'suggest_circle': return await circles(phrase(args.interest), false, ctx, spaceId)
      case 'find_host': return await circles(phrase(args.topic), true, ctx, spaceId)
      case 'find_events': return await events(args, ctx, spaceId)
      case 'find_practices': return await practices(args, ctx, spaceId)
      default: return 'No result.'
    }
  } catch {
    return 'Lookup unavailable. Explain that you cannot verify this right now and offer to try again.'
  }
}
