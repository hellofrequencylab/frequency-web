import { pacificDay } from '@/lib/core/launch-dates'

// HOST HEALTH, THE MATH (LIVE-3742). Pure: no imports that touch a database, a clock or a request, so
// every rule on /admin/hosts is stated once here and tested in host-health-core.test.ts.
//
// THE QUESTION. The year-one goal is 20 outside hosts with weekly RSVPs. This turns the raw rows
// (Spaces, people, events, RSVPs, Circles) into one row per host and the handful of numbers a person
// running operations needs: who is getting RSVPs, who is at zero, and what to say to each.
//
// THE RULES, in the order they are applied:
//
//   1. WHO HOSTS AN EVENT. The Space that hosts it (lib/events/belonging.ts hostingSpaceId: host_space_id,
//      else the Space it lives under, never the root Space). With no hosting Space, the member in
//      events.host_id. A member who owns a Space is the same host as that Space, so their personal events
//      fold into it (one row per host, never two).
//   2. A LISTING NOBODY HAS CLAIMED IS NOT A HOST. An event with no host_id and no host_space_id was put
//      up by Frequency from a poster or a web page and is waiting for its organizer. It is counted apart.
//   3. FREQUENCY'S OWN. The house Space (slug `hq`), a Space with no owner, a Space owned by the house
//      account (@frequency: demo Spaces and Spaces set up for someone who has not claimed them), and
//      anything owned by staff or by one of our own sign-in addresses (lib/comms/internal-addresses.ts,
//      which is how a test account is told apart). None of these count toward the 20.
//   4. WHAT COUNTS AS AN EVENT. Published, not cancelled, not removed. Each date of a series is one event.
//      Drafts are counted beside, never as events.
//   5. WHAT COUNTS AS AN RSVP. A "going" row in event_rsvps that is not waiting on the host's approval.
//      A guest with no account is a row there too (guest_email set, profile_id null) and counts the same.
//      Left out: the host's own RSVP to their own event, RSVPs from staff and the house account, and
//      RSVPs from our own addresses.
//   6. WEEKLY. The last 28 days are cut into four 7-day windows ending now. A host has "weekly RSVPs"
//      when at least 3 of the 4 windows hold at least one counted RSVP (by the time the RSVP was made).

export const WEEKLY_TARGET = 20
export const WEEKS = 4
export const WEEKLY_MIN_WEEKS = 3
export const NEW_SPACE_DAYS = 30
export const HOSTS_HREF = '/admin/hosts'

const DAY_MS = 24 * 60 * 60 * 1000

/** The words for the weekly rule, shown on the page so the number is never a mystery. */
export const WEEKLY_RULE = `at least one RSVP in ${WEEKLY_MIN_WEEKS} of the last ${WEEKS} weeks`

export interface HostSpaceIn {
  id: string
  slug: string
  name: string
  status: string | null
  type: string | null
  ownerId: string | null
  createdAt: string | null
  /** A claim link exists and nobody has used it: the Space was set up for someone who has not taken it. */
  awaitingClaim: boolean
}

export interface HostPersonIn {
  id: string
  name: string
  handle: string | null
  lastSeenAt: string | null
  /** The house account (@frequency) or the system profile. */
  platform: boolean
  /** Staff, or a sign-in address that is one of our own (a test account). */
  internal: boolean
}

export interface HostEventIn {
  id: string
  hostId: string | null
  hostSpaceId: string | null
  spaceId: string | null
  startsAt: string | null
  status: string | null
  cancelled: boolean
  organizerName: string | null
}

export interface HostRsvpIn {
  eventId: string
  profileId: string | null
  /** True when a guest RSVP came from one of our own addresses. */
  guestInternal: boolean
  matchedId?: string
  guestKey?: string
  attendedAt?: string | null
  createdAt: string | null
}

interface HostCircleIn {
  hostId: string | null
  spaceId: string | null
  status: string | null
}

/** A CRM record on Frequency's own pipeline for the person behind a host. */
export interface HostCrmIn {
  profileId: string
  kind: 'deal' | 'contact'
  id: string
  /** Open deals lead; the newest wins inside a kind. */
  open: boolean
  createdAt: string | null
}

export interface HostHealthInput {
  now: number
  rootSpaceId: string | null
  houseSpaceSlugs: readonly string[]
  spaces: HostSpaceIn[]
  people: HostPersonIn[]
  events: HostEventIn[]
  rsvps: HostRsvpIn[]
  circles: HostCircleIn[]
  crm: HostCrmIn[]
}

type HostKind = 'space' | 'member'

export interface HostRow {
  key: string
  kind: HostKind
  name: string
  /** The Space or the member page. */
  href: string | null
  /** Where their events are listed. */
  eventsHref: string | null
  /** The Console page for a Space. */
  adminHref: string | null
  crmHref: string | null
  crmLabel: 'Deal' | 'Contact' | null
  /** Frequency's own (rule 3). Never counted toward the target. */
  own: boolean
  ownReason: string | null
  upcoming: number
  upcomingDrafts: number
  /** Published events ever, past and coming. */
  events: number
  /** Events of any status, drafts included. Zero means they never started one. */
  eventsAnyStatus: number
  rsvps7: number
  rsvps30: number
  /** Staff-only, derived from current valid seats. No identities leave the reducer. */
  signals: { 'host.first_outside_rsvp': string | null; 'host.repeat_attendee': number }
  /** Counted RSVPs on events that have not happened yet. */
  upcomingRsvps: number
  /** RSVPs per 7-day window, oldest first, newest last. */
  weeks: number[]
  weeksWithRsvps: number
  weekly: boolean
  lastEventAt: string | null
  nextEventAt: string | null
  lastActiveAt: string | null
  createdAt: string | null
  newSpace: boolean
  suggestion: string
}

export interface HostHealthNumbers {
  outsideHosts: number
  outsideHostsWeekly: number
  outsideHostsWeeklyTarget: number
  hostsWithRsvps30d: number
  hostsAtZero: number
  hostsNoUpcoming: number
  newSpaces: number
  newSpacesNoEvent: number
  ownHosts: number
  /** Rule 2: listings waiting for their organizer. */
  unclaimedDates: number
  unclaimedUpcomingDates: number
  unclaimedOrganizers: number
  unclaimedRsvps: number
  /** RSVPs counted for a host, all time, and how many of those came from guests with no account. */
  rsvpsCounted: number
  guestRsvpsCounted: number
  /** RSVPs left out by rule 5 (the host's own, the team's, test addresses). */
  rsvpsLeftOut: number
}

interface HostHealth {
  rows: HostRow[]
  numbers: HostHealthNumbers
}

export type HostFilter = 'all' | 'getting' | 'zero' | 'no-upcoming' | 'own'

/** Parse ?show= into a filter (default all). PURE. */
export function hostFilter(raw: string | null | undefined): HostFilter {
  return raw === 'getting' || raw === 'zero' || raw === 'no-upcoming' || raw === 'own' ? raw : 'all'
}

/** The three predicates behind the top numbers and the chips. One definition, so they cannot disagree. */
export const gettingRsvps = (r: HostRow) => !r.own && r.rsvps30 > 0
export const atZero = (r: HostRow) => !r.own && r.upcoming > 0 && r.upcomingRsvps === 0
export const noUpcoming = (r: HostRow) => !r.own && r.upcoming === 0

/** Rows for one chip. "All" keeps Frequency's own at the bottom, where the sort already put them. PURE. */
export function filterHosts(rows: HostRow[], filter: HostFilter): HostRow[] {
  if (filter === 'getting') return rows.filter(gettingRsvps)
  if (filter === 'zero') return rows.filter(atZero)
  if (filter === 'no-upcoming') return rows.filter(noUpcoming)
  if (filter === 'own') return rows.filter((r) => r.own)
  return rows
}

const ms = (iso: string | null | undefined): number | null => {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isFinite(t) ? t : null
}

/** Which 7-day window an RSVP falls in: 0 is the newest, WEEKS - 1 the oldest, null is outside 28 days. PURE. */
export function weekIndex(createdAt: string | null, now: number): number | null {
  const t = ms(createdAt)
  if (t === null || t > now) return null
  const i = Math.floor((now - t) / (7 * DAY_MS))
  return i < WEEKS ? i : null
}

/** The Space that hosts an event by rule 1, or null. Mirrors lib/events/belonging.ts hostingSpaceId. PURE. */
function hostingSpace(e: HostEventIn, rootSpaceId: string | null): string | null {
  const id = (e.hostSpaceId ?? e.spaceId)?.trim()
  if (!id || (rootSpaceId && id === rootSpaceId)) return null
  return id
}

/** Rule 2: no host on either axis. PURE. */
export function isUnclaimedListing(e: Pick<HostEventIn, 'hostId' | 'hostSpaceId'>): boolean {
  return !e.hostId && !e.hostSpaceId
}

/** Rule 3 for a Space: why it is Frequency's own, or null when it is an outside host. PURE. */
export function spaceOwnReason(space: HostSpaceIn, owner: HostPersonIn | undefined, houseSpaceSlugs: readonly string[]): string | null {
  if (houseSpaceSlugs.includes(space.slug)) return "Frequency's own Space"
  if (!space.ownerId || !owner) return 'No owner yet'
  if (owner.platform) return space.awaitingClaim ? 'Set up by Frequency, not claimed yet' : 'Run from the Frequency account'
  if (owner.internal) return 'Run by the Frequency team'
  return null
}

/** Rule 3 for a member host. PURE. */
function memberOwnReason(person: HostPersonIn): string | null {
  if (person.platform) return 'The Frequency account'
  if (person.internal) return 'On the Frequency team'
  return null
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** One plain line on what to do about this host. PURE. */
export function suggestionFor(r: Omit<HostRow, 'suggestion'>, now: number): string {
  if (r.own) return 'Run by Frequency. Does not count toward the 20.'
  if (r.upcoming > 0 && r.upcomingRsvps === 0) return `Has ${plural(r.upcoming, 'event')} coming up and no RSVPs: help them share the link.`
  if (r.upcoming === 0) {
    if (r.events === 0 && r.upcomingDrafts > 0) return `Has ${plural(r.upcomingDrafts, 'draft')} and nothing published: help them publish one.`
    if (r.eventsAnyStatus === 0) {
      if (r.kind === 'member') return 'Hosts a Circle with no event yet: help them set the first date.'
      return r.newSpace ? 'New Space with no event yet: help them post their first one.' : 'Has never posted an event: ask what is in the way.'
    }
    if (r.rsvps30 > 0) return 'Got RSVPs lately and has nothing coming up: ask for the next date.'
    const last = ms(r.lastEventAt)
    if (last !== null) return `Last event was ${plural(Math.max(1, Math.round((now - last) / DAY_MS)), 'day')} ago and nothing is coming up: ask about the next date.`
    return 'Nothing coming up: ask about the next date.'
  }
  if (r.weekly) return 'Getting RSVPs most weeks. Thank them and ask what is working.'
  if (r.rsvps30 > 0) return `Got RSVPs in ${r.weeksWithRsvps} of the last ${WEEKS} weeks: help them make it every week.`
  return 'No new RSVPs in a month: check in.'
}

/** Worst first: at zero, then nothing coming up, then quiet, then some RSVPs, then weekly. Own last. PURE. */
function hostRank(r: HostRow): number {
  if (r.own) return 5
  if (atZero(r)) return 0
  if (noUpcoming(r)) return 1
  if (r.rsvps30 === 0) return 2
  return r.weekly ? 4 : 3
}

function sortHosts(rows: HostRow[]): HostRow[] {
  return [...rows].sort(
    (a, b) =>
      hostRank(a) - hostRank(b) ||
      b.upcoming - a.upcoming ||
      a.rsvps30 - b.rsvps30 ||
      (ms(b.lastEventAt) ?? 0) - (ms(a.lastEventAt) ?? 0) ||
      a.name.localeCompare(b.name),
  )
}

interface Acc {
  key: string
  kind: HostKind
  spaceId: string | null
  personId: string | null
  upcoming: number
  upcomingDrafts: number
  events: number
  eventsAnyStatus: number
  rsvps7: number
  rsvps30: number
  upcomingRsvps: number
  weeks: number[]
  lastEventAt: number | null
  nextEventAt: number | null
}

/** Rows in, one row per host and the top numbers out. PURE: `now` is passed in. */
export function buildHostHealth(input: HostHealthInput): HostHealth {
  const { now, rootSpaceId } = input
  const people = new Map(input.people.map((p) => [p.id, p]))
  // Only a live Space is a host: the root Space is the platform itself, and a suspended or archived
  // Space is not somebody to call.
  const spaces = new Map(
    input.spaces.filter((s) => s.id !== rootSpaceId && s.type !== 'root' && (s.status ?? 'active') === 'active').map((s) => [s.id, s]),
  )
  // Rule 1: a member who owns a Space is that Space. The oldest Space wins when they own several.
  // Never for the house account, which holds many Spaces that are not one host.
  const spaceOfOwner = new Map<string, string>()
  for (const s of [...spaces.values()].sort((a, b) => (ms(a.createdAt) ?? 0) - (ms(b.createdAt) ?? 0))) {
    const owner = s.ownerId ? people.get(s.ownerId) : undefined
    if (s.ownerId && owner && !owner.platform && !spaceOfOwner.has(s.ownerId)) spaceOfOwner.set(s.ownerId, s.id)
  }

  const firstRsvp = new Map<string, number>()
  const visits = new Map<string, Map<string, Set<string>>>()
  const accs = new Map<string, Acc>()
  const acc = (kind: HostKind, id: string): Acc => {
    const key = `${kind}:${id}`
    let a = accs.get(key)
    if (!a) {
      a = {
        key, kind, spaceId: kind === 'space' ? id : null, personId: kind === 'member' ? id : null,
        upcoming: 0, upcomingDrafts: 0, events: 0, eventsAnyStatus: 0, rsvps7: 0, rsvps30: 0, upcomingRsvps: 0,
        weeks: Array.from({ length: WEEKS }, () => 0), lastEventAt: null, nextEventAt: null,
      }
      accs.set(key, a)
    }
    return a
  }
  for (const s of spaces.values()) acc('space', s.id)

  const hostOf = (e: HostEventIn): Acc | null => {
    if (isUnclaimedListing(e)) return null
    const sid = hostingSpace(e, rootSpaceId)
    if (sid && spaces.has(sid)) return acc('space', sid)
    if (!e.hostId || !people.has(e.hostId)) return null
    const owned = spaceOfOwner.get(e.hostId)
    return owned ? acc('space', owned) : acc('member', e.hostId)
  }

  const numbers: HostHealthNumbers = {
    outsideHosts: 0, outsideHostsWeekly: 0, outsideHostsWeeklyTarget: WEEKLY_TARGET, hostsWithRsvps30d: 0, hostsAtZero: 0,
    hostsNoUpcoming: 0, newSpaces: 0, newSpacesNoEvent: 0, ownHosts: 0, unclaimedDates: 0, unclaimedUpcomingDates: 0,
    unclaimedOrganizers: 0, unclaimedRsvps: 0, rsvpsCounted: 0, guestRsvpsCounted: 0, rsvpsLeftOut: 0,
  }

  const eventHost = new Map<string, { acc: Acc | null; event: HostEventIn; counts: boolean; unclaimed: boolean; upcoming: boolean }>()
  const organizers = new Set<string>()
  for (const e of input.events) {
    const starts = ms(e.startsAt)
    const published = e.status === 'published' && !e.cancelled
    const upcoming = starts !== null && starts > now
    const unclaimed = isUnclaimedListing(e)
    if (unclaimed) {
      if (published) {
        numbers.unclaimedDates += 1
        if (upcoming) numbers.unclaimedUpcomingDates += 1
        const who = e.organizerName?.trim().toLowerCase()
        if (who) organizers.add(who)
      }
      eventHost.set(e.id, { acc: null, event: e, counts: published, unclaimed: true, upcoming })
      continue
    }
    const a = hostOf(e)
    eventHost.set(e.id, { acc: a, event: e, counts: published, unclaimed: false, upcoming })
    if (!a || e.cancelled) continue
    a.eventsAnyStatus += 1
    if (!published) {
      if (e.status === 'draft' && upcoming) a.upcomingDrafts += 1
      continue
    }
    a.events += 1
    if (starts === null) continue
    if (upcoming) {
      a.upcoming += 1
      if (a.nextEventAt === null || starts < a.nextEventAt) a.nextEventAt = starts
    } else if (a.lastEventAt === null || starts > a.lastEventAt) a.lastEventAt = starts
  }
  numbers.unclaimedOrganizers = organizers.size

  // A member who hosts a live Circle of their own (not inside somebody's Space) is a host too, events or not.
  for (const c of input.circles) {
    if (c.status !== 'active' || !c.hostId || !people.has(c.hostId)) continue
    if (c.spaceId && c.spaceId !== rootSpaceId && spaces.has(c.spaceId)) continue
    const owned = spaceOfOwner.get(c.hostId)
    if (!owned) acc('member', c.hostId)
  }

  for (const r of input.rsvps) {
    const hit = eventHost.get(r.eventId)
    if (!hit || !hit.counts) continue
    if (hit.unclaimed) {
      numbers.unclaimedRsvps += 1
      continue
    }
    const a = hit.acc
    if (!a) continue
    const member = r.profileId ?? r.matchedId
    const person = member ? people.get(member) : undefined
    const hostPersonId = a.kind === 'space' ? spaces.get(a.spaceId ?? '')?.ownerId ?? null : a.personId
    const own = !!member && (member === hit.event.hostId || member === hostPersonId)
    if (own || r.guestInternal || person?.platform || person?.internal) {
      numbers.rsvpsLeftOut += 1
      continue
    }
    numbers.rsvpsCounted += 1
    if (!r.profileId) numbers.guestRsvpsCounted += 1
    if (hit.upcoming) a.upcomingRsvps += 1
    const made = ms(r.createdAt)
    if (made !== null && made <= now) {
      const identity = member ? `member:${member}` : r.guestKey
      if (identity) {
        firstRsvp.set(a.key, Math.min(firstRsvp.get(a.key) ?? made, made))
        const checked = ms(r.attendedAt)
        const starts = ms(hit.event.startsAt)
        if (checked !== null && checked <= now && starts !== null && starts <= now) {
          let guests = visits.get(a.key)
          if (!guests) visits.set(a.key, guests = new Map())
          let days = guests.get(identity)
          if (!days) guests.set(identity, days = new Set())
          days.add(pacificDay(new Date(starts)))
        }
      }
      if (now - made <= 7 * DAY_MS) a.rsvps7 += 1
      if (now - made <= 30 * DAY_MS) a.rsvps30 += 1
    }
    const w = weekIndex(r.createdAt, now)
    if (w !== null) a.weeks[WEEKS - 1 - w] += 1
  }

  // The best CRM record per person: an open deal, else any deal, else a contact; newest inside each.
  const crmScore = (c: HostCrmIn) => (c.kind === 'deal' ? (c.open ? 2 : 1) : 0)
  const crm = new Map<string, HostCrmIn>()
  for (const c of input.crm) {
    const best = crm.get(c.profileId)
    if (!best || crmScore(c) > crmScore(best) || (crmScore(c) === crmScore(best) && (ms(c.createdAt) ?? 0) > (ms(best.createdAt) ?? 0))) crm.set(c.profileId, c)
  }

  const iso = (t: number | null) => (t === null ? null : new Date(t).toISOString())
  const rows: HostRow[] = []
  for (const a of accs.values()) {
    const space = a.spaceId ? spaces.get(a.spaceId) : undefined
    const person = a.kind === 'space' ? (space?.ownerId ? people.get(space.ownerId) : undefined) : people.get(a.personId ?? '')
    if (a.kind === 'space' && !space) continue
    if (a.kind === 'member' && !person) continue
    const ownReason = a.kind === 'space' ? spaceOwnReason(space!, person, input.houseSpaceSlugs) : memberOwnReason(person!)
    const record = person ? crm.get(person.id) : undefined
    const created = ms(space?.createdAt)
    const weeksWithRsvps = a.weeks.filter((n) => n > 0).length
    const base: Omit<HostRow, 'suggestion'> = {
      key: a.key,
      kind: a.kind,
      name: a.kind === 'space' ? space!.name : person!.name,
      href: a.kind === 'space' ? `/spaces/${space!.slug}` : person!.handle ? `/people/${person!.handle}` : null,
      eventsHref: a.kind === 'space' ? `/spaces/${space!.slug}/events` : a.upcoming > 0 && person!.handle ? `/discover/events/organizer/${person!.handle}` : null,
      adminHref: a.kind === 'space' ? `/admin/spaces/${space!.id}` : null,
      crmHref: record ? (record.kind === 'deal' ? `/admin/crm/pipeline/${record.id}` : `/admin/crm/contacts/${record.id}`) : null,
      crmLabel: record ? (record.kind === 'deal' ? 'Deal' : 'Contact') : null,
      own: ownReason !== null,
      ownReason,
      upcoming: a.upcoming,
      upcomingDrafts: a.upcomingDrafts,
      events: a.events,
      eventsAnyStatus: a.eventsAnyStatus,
      signals: {
        'host.first_outside_rsvp': ownReason ? null : iso(firstRsvp.get(a.key) ?? null),
        'host.repeat_attendee': ownReason ? 0 : [...(visits.get(a.key)?.values() ?? [])].filter(days => days.size >= 2).length,
      },
      rsvps7: a.rsvps7,
      rsvps30: a.rsvps30,
      upcomingRsvps: a.upcomingRsvps,
      weeks: a.weeks,
      weeksWithRsvps,
      weekly: weeksWithRsvps >= WEEKLY_MIN_WEEKS,
      lastEventAt: iso(a.lastEventAt),
      nextEventAt: iso(a.nextEventAt),
      lastActiveAt: person?.lastSeenAt ?? null,
      createdAt: space?.createdAt ?? null,
      newSpace: a.kind === 'space' && created !== null && now - created <= NEW_SPACE_DAYS * DAY_MS,
    }
    rows.push({ ...base, suggestion: suggestionFor(base, now) })
  }

  for (const r of rows) {
    if (r.own) {
      numbers.ownHosts += 1
      continue
    }
    numbers.outsideHosts += 1
    if (r.weekly) numbers.outsideHostsWeekly += 1
    if (gettingRsvps(r)) numbers.hostsWithRsvps30d += 1
    if (atZero(r)) numbers.hostsAtZero += 1
    if (noUpcoming(r)) numbers.hostsNoUpcoming += 1
    if (r.newSpace) {
      numbers.newSpaces += 1
      if (r.eventsAnyStatus === 0) numbers.newSpacesNoEvent += 1
    }
  }

  return { rows: sortHosts(rows), numbers }
}
