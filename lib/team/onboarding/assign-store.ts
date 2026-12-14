import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import type { CommunityRole } from '@/lib/core/roles'
import { isStaffRole, type StaffRole } from '@/lib/core/staff-roles'
import { PENDING_PREFIX, TEAM_TAG, type TeamGroup } from '@/lib/team/team-core'
import { grantTeamFromBlock, loadTeamBoard } from '@/lib/team/team'
import { TEAM_ONBOARDING_CATEGORY, TEAM_ONBOARDING_SPACE_SLUG, TRACKS, readPicks, tracksForPerson, type OnboardingPerson, type OnboardingPicks, type TrackSlug } from './contract'
import { ONBOARDING_KEY, cleanBuddy, isAssigned, layerRows, picksFromChoice, seatPlan, withPicks, type LayerRow } from './assign'
import { linkStatus, linkToken, newStoredLink, readLinkToken, readStoredLink } from './link'

// TEAM ONBOARDING, ASSIGNMENT: the read and write half (LIVE-3786). The pure rules are ./assign.ts.
//
// Reads with the service role, like the Team board it sits beside: a teammate's tag, staff role, library roles
// and Journey seats cross people, so no one session can read them. Every read fails safe to "nothing".
//
// NOTHING HERE SENDS ANYTHING. Assigning writes the picks onto the team tag context (or, with no account yet,
// the pending contact's meta.team) and, for a teammate with an account, one solo journey_enrollments row per
// track. It never calls adoptPlan (which notifies the Journey's author), never inserts a notification, and
// never touches an email lane. A teammate with no account gets no seat at all until they sign in.
//
// THE LINK (LIVE-3787, ./link.ts): the Janitor mints or revokes a teammate's onboarding link here, and
// redeemOnboardingLink is what the link's landing page (/team-invite/<token>) runs for the signed-in arrival.
//
// authz-delegated: the roster, save, catch-up, mint and revoke callers are /admin/team/onboarding (page and
// actions), which runs requireAdmin('admin') first. redeemOnboardingLink is called by /team-invite/<token> with
// the session's own profile id; the signed token and its stored, unused copy are the authority, and it only
// ever writes for that profile and the one pending contact the token names.

const db = () => createAdminClient()
type Row = Record<string, unknown>
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const obj = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {})

async function rows(label: string, run: () => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  try {
    const { data, error } = await run()
    if (error) {
      log.warn('team.onboarding.read_failed', { part: label, db_error: error.message })
      return []
    }
    return (data ?? []) as Row[]
  } catch (err) {
    log.warn('team.onboarding.read_failed', { part: label, error: err instanceof Error ? err.message : String(err) })
    return []
  }
}

type Seat = 'done' | 'enrolled' | 'ready' | 'waiting'

export interface RosterPerson {
  /** A profile id, or a pending teammate's contact id behind PENDING_PREFIX. */
  id: string
  pending: boolean
  name: string
  group: TeamGroup
  position: string
  staffRole: StaffRole | null
  /** The Janitor has saved picks for them at least once. */
  assigned: boolean
  buddy: string | null
  /** Every track they get now (core, role rules, picks), in order, with its seat. */
  tracks: { slug: TrackSlug; code: string; title: string; core: boolean; seat: Seat }[]
  layers: LayerRow[]
  /** Their onboarding link: `token` only while it still opens (unused, unexpired, not revoked). */
  link: { token: string | null; exp: string; usedAt: string | null } | null
}

interface Loaded {
  people: (RosterPerson & { facts: OnboardingPerson; picks: OnboardingPicks; ctx: unknown; plan: ReturnType<typeof seatPlan> })[]
  /** How many of the twelve track Journeys exist and are live. */
  built: number
}

/** The track Journeys that exist on the Frequency Space and are live. A track with no Journey yet is skipped. */
async function readTrackPlans(): Promise<{ slug: string; id: string }[]> {
  const space = await rows('space', () => db().from('spaces').select('id').eq('slug', TEAM_ONBOARDING_SPACE_SLUG).limit(1))
  const spaceId = str(space[0]?.id)
  if (!spaceId) return []
  const data = await rows('plans', () =>
    db().from('journey_plans').select('id, slug').eq('space_id', spaceId).eq('category', TEAM_ONBOARDING_CATEGORY).eq('status', 'approved').in('slug', TRACKS.map((t) => t.slug)),
  )
  return data.map((p) => ({ slug: String(p.slug), id: String(p.id) }))
}

async function load(): Promise<Loaded> {
  // The board read also moves a pending teammate who has since signed up onto their tag, picks included.
  const { board } = await loadTeamBoard()
  const accountIds = board.cards.filter((c) => !c.pending).map((c) => c.id)
  const contactIds = board.cards.filter((c) => c.pending).map((c) => c.id.slice(PENDING_PREFIX.length))
  const plans = await readTrackPlans()
  const none = Promise.resolve([] as Row[])
  const [tags, contacts, staff, profiles, seats] = await Promise.all([
    accountIds.length ? rows('tags', () => db().from('member_tags').select('profile_id, context').eq('tag_key', TEAM_TAG).in('profile_id', accountIds)) : none,
    contactIds.length ? rows('contacts', () => db().from('contacts').select('id, meta').in('id', contactIds).is('profile_id', null)) : none,
    accountIds.length ? rows('staff', () => db().from('team_members').select('profile_id, role').in('profile_id', accountIds)) : none,
    accountIds.length ? rows('profiles', () => db().from('profiles').select('id, community_role').in('id', accountIds)) : none,
    accountIds.length && plans.length
      ? rows('seats', () => db().from('journey_enrollments').select('profile_id, plan_id, completed_at').in('profile_id', accountIds).in('plan_id', plans.map((p) => p.id)).is('run_id', null))
      : none,
  ])
  const ctxOf = new Map<string, unknown>()
  for (const t of tags) ctxOf.set(String(t.profile_id), t.context)
  for (const c of contacts) ctxOf.set(`${PENDING_PREFIX}${String(c.id)}`, obj(c.meta).team)
  const staffOf = new Map(staff.map((s) => [String(s.profile_id), isStaffRole(str(s.role)) ? (s.role as StaffRole) : null]))
  const communityOf = new Map(profiles.map((p) => [String(p.id), (str(p.community_role) as CommunityRole | null) ?? null]))

  const people = board.cards.map((c) => {
    const ctx = ctxOf.get(c.id)
    const picks = readPicks(obj(ctx)[ONBOARDING_KEY])
    const facts: OnboardingPerson = { group: c.group, staffRole: staffOf.get(c.id) ?? null, buildRoles: c.libraryRoles, communityRole: communityOf.get(c.id) ?? null }
    const slugs = tracksForPerson(facts, picks)
    const mine = c.pending ? [] : seats.filter((s) => String(s.profile_id) === c.id).map((s) => ({ planId: String(s.plan_id), done: !!s.completed_at }))
    const plan = seatPlan(slugs, plans, mine)
    const stored = readStoredLink(obj(obj(ctx)[ONBOARDING_KEY]).link)
    return {
      id: c.id,
      pending: c.pending,
      name: c.name,
      group: c.group,
      position: c.position,
      staffRole: facts.staffRole,
      assigned: isAssigned(ctx),
      buddy: picks.buddy,
      tracks: slugs.map((slug) => {
        const t = TRACKS.find((x) => x.slug === slug)!
        return { slug, code: t.code, title: t.title, core: t.level === 1, seat: plan.state[slug] ?? 'waiting' }
      }),
      layers: layerRows(facts, picks),
      link: stored ? { token: linkStatus(stored, stored.id, null) === 'live' ? linkToken(c.id, stored) : null, exp: stored.exp, usedAt: stored.usedAt } : null,
      facts,
      picks,
      ctx,
      plan,
    }
  })
  return { people, built: plans.length }
}

/** Everyone on the Team (accounts and pending contacts) with their tracks, layers, buddy and seats. */
export async function loadOnboardingRoster(): Promise<{ people: RosterPerson[]; built: number }> {
  const { people, built } = await load()
  return { people: people.map(({ facts: _f, picks: _p, ctx: _c, plan: _s, ...rest }) => rest), built }
}

/** Write the seats a plan asks for: a solo enrollment per new track. Only a Save by the Janitor (`drop`) also
 *  removes the unfinished seat of a layer the person no longer has; catching up never takes a seat away.
 *  Idempotent (journey_enrollments_solo_uq); returns how many seats were added. */
async function applySeats(profileId: string, plan: { enroll: string[]; drop: string[] }, drop = false): Promise<number> {
  let added = 0
  for (const planId of plan.enroll) {
    const { error } = await db().from('journey_enrollments').insert({ plan_id: planId, profile_id: profileId })
    if (!error) added++
    else if (error.code !== '23505') log.warn('team.onboarding.enroll_failed', { db_error: error.message })
  }
  if (drop && plan.drop.length) {
    const { error } = await db().from('journey_enrollments').delete().eq('profile_id', profileId).in('plan_id', plan.drop).is('run_id', null).is('completed_at', null)
    if (error) log.warn('team.onboarding.unenroll_failed', { db_error: error.message })
  }
  return added
}

/** Write one teammate's whole team context back: the tag for an account, meta.team for a pending contact. */
async function writeContext(id: string, next: Row): Promise<boolean> {
  // A context with no group was built from a failed read: writing it would wipe the person's group and position.
  if (typeof next.group !== 'string') return false
  if (id.startsWith(PENDING_PREFIX)) {
    const contactId = id.slice(PENDING_PREFIX.length)
    const found = await rows('contact_get', () => db().from('contacts').select('meta').eq('id', contactId).is('profile_id', null).limit(1))
    if (!found[0]) return false
    const { error } = await db().from('contacts').update({ meta: { ...obj(found[0].meta), team: next } as never }).eq('id', contactId).is('profile_id', null)
    if (error) log.warn('team.onboarding.save_failed', { db_error: error.message })
    return !error
  }
  const { error } = await db().from('member_tags').update({ context: next as never }).eq('profile_id', id).eq('tag_key', TEAM_TAG)
  if (error) log.warn('team.onboarding.save_failed', { db_error: error.message })
  return !error
}

/**
 * Save one teammate's layers and buddy, and enroll them when they have an account. `ticked` are the layer
 * slugs left on. Returns 'missing' when the id is not on the Team (nothing is written), 'failed' when the
 * picks could not be saved (nobody is enrolled on picks that did not save).
 */
export async function saveOnboardingPicks(id: string, ticked: readonly string[], buddy: string | null, by: string): Promise<'saved' | 'missing' | 'failed'> {
  const { people } = await load()
  const person = people.find((p) => p.id === id)
  if (!person) return 'missing'
  const accounts = new Set(people.filter((p) => !p.pending).map((p) => p.id))
  const picks = picksFromChoice(person.facts, ticked, cleanBuddy(buddy, id, accounts))
  const next = withPicks(person.ctx, picks, { by, at: new Date().toISOString() })

  if (!(await writeContext(id, next))) return 'failed'
  // No account, so no seat: they are enrolled when they sign in.
  if (person.pending) return 'saved'
  // Read again so the seats follow the picks just saved: new tracks gain a seat, a layer taken off loses its
  // unfinished one.
  const after = (await load()).people.find((p) => p.id === id)
  if (after) await applySeats(id, after.plan, true)
  return 'saved'
}

/** Catch up: give every assigned teammate with an account the seats they are owed (a track built since they
 *  were assigned, or someone who signed up since). Never enrolls a person the Janitor has not assigned. */
export async function enrollAssigned(): Promise<number> {
  const { people } = await load()
  let added = 0
  for (const p of people) if (p.assigned && !p.pending) added += await applySeats(p.id, p.plan)
  return added
}

// ── The onboarding link (LIVE-3787) ──────────────────────────────────────────────────────────────

const withLink = (ctx: unknown, link: Row | null): Row => {
  const block = { ...obj(obj(ctx)[ONBOARDING_KEY]) }
  if (link) block.link = link
  else delete block.link
  return { ...obj(ctx), [ONBOARDING_KEY]: block }
}

/** Make a fresh onboarding link for one teammate. It replaces any link they had (the old one stops working)
 *  and assigns them if the Janitor had not saved their picks yet, since the link is the assignment. */
export async function mintOnboardingLink(id: string, by: string): Promise<boolean> {
  const person = (await load()).people.find((p) => p.id === id)
  if (!person) return false
  const base = person.assigned ? person.ctx : withPicks(person.ctx, person.picks, { by, at: new Date().toISOString() })
  return writeContext(id, withLink(base, { ...newStoredLink(), by }))
}

/** Revoke a teammate's onboarding link. Their picks and seats stay. */
export async function revokeOnboardingLink(id: string): Promise<boolean> {
  const person = (await load()).people.find((p) => p.id === id)
  return person ? writeContext(id, withLink(person.ctx, null)) : false
}

const usedBy = (team: unknown, profileId: string): Row => {
  const link = obj(obj(obj(team)[ONBOARDING_KEY]).link)
  return withLink(team, { ...link, usedAt: str(link.usedAt) ?? new Date().toISOString(), usedBy: profileId })
}

/**
 * A signed-in person arrives through an onboarding link. When the link is good: a pending teammate's contact is
 * linked to this account and their Team tag, picks and birth details move onto it (the same grant a matching
 * sign-up email gives), the link is stamped used, and they are enrolled in every track that is built. A bad,
 * used, expired, revoked or someone-else's link returns 'dead' and grants nothing. The same person opening
 * their own used link again is let through; nothing new is granted beyond seats they were already owed.
 */
export async function redeemOnboardingLink(token: string, profileId: string): Promise<'ok' | 'dead'> {
  const parsed = readLinkToken(token)
  if (!parsed) return 'dead'
  let viaTag = !parsed.personId.startsWith(PENDING_PREFIX)
  if (viaTag && parsed.personId !== profileId) return 'dead'

  if (!viaTag) {
    const contactId = parsed.personId.slice(PENDING_PREFIX.length)
    const found = await rows('link_contact', () => db().from('contacts').select('id, space_id, profile_id, meta').eq('id', contactId).limit(1))
    const contact = found[0]
    const linked = str(contact?.profile_id)
    if (!contact || (linked && linked !== profileId)) return 'dead'
    const team = obj(contact.meta).team
    if (!team || typeof team !== 'object') {
      // Already moved onto the tag (their sign-up email matched the contact). Only that same person carries on.
      if (linked !== profileId) return 'dead'
      viaTag = true
    } else {
      const status = linkStatus(readStoredLink(obj(obj(team)[ONBOARDING_KEY]).link), parsed.id, profileId)
      if (status !== 'live' && status !== 'mine') return 'dead'
      const stamped = usedBy(team, profileId)
      if (status === 'live') {
        // THE SINGLE USE: one conditional write wins the link. It only lands while the stored link still names
        // this token, is unused, and the contact is nobody else's.
        const claim = db().from('contacts').update({ meta: { ...obj(contact.meta), team: stamped } as never }).eq('id', contactId) as unknown as {
          eq(c: string, v: string): { is(c: string, v: null): { or(f: string): { select(c: string): PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> } } }
        }
        const won = await claim.eq('meta->team->onboarding->link->>id', parsed.id).is('meta->team->onboarding->link->>usedAt', null).or(`profile_id.is.null,profile_id.eq.${profileId}`).select('id')
        if (won.error || !won.data?.length) return 'dead'
      }
      if (!(await grantTeamFromBlock(profileId, stamped))) return 'dead'
      // The contact becomes this person's CRM record, unless they already have one in that Space.
      const own = await rows('link_own_contact', () => db().from('contacts').select('id').eq('space_id', String(contact.space_id)).eq('profile_id', profileId).neq('id', contactId).limit(1))
      const rest = { ...obj(contact.meta) }
      delete rest.team
      const { error } = await db().from('contacts').update({ meta: rest as never, ...(own[0] ? {} : { profile_id: profileId }) }).eq('id', contactId)
      if (error) log.warn('team.onboarding.link_contact_failed', { db_error: error.message })
    }
  }

  if (viaTag) {
    const tag = await rows('link_tag', () => db().from('member_tags').select('context').eq('profile_id', profileId).eq('tag_key', TEAM_TAG).is('expires_at', null).limit(1))
    if (!tag[0]) return 'dead'
    const status = linkStatus(readStoredLink(obj(obj(tag[0].context)[ONBOARDING_KEY]).link), parsed.id, profileId)
    if (status !== 'live' && status !== 'mine') return 'dead'
    if (status === 'live' && !(await writeContext(profileId, usedBy(tag[0].context, profileId)))) return 'dead'
  }

  const me = (await load()).people.find((p) => p.id === profileId)
  if (me) await applySeats(profileId, me.plan)
  return 'ok'
}
