import 'server-only'
import { randomUUID } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { createBlankCircleDraft } from '@/lib/circles/draft'
import { openOrGetConversation } from '@/lib/comms/conversations'
import { getStages } from '@/lib/crm/pipeline'
import { patchSpacePreferences } from '@/lib/spaces/store'
import { getMyOnboarding } from '@/lib/team/onboarding/progress'
import { SANDBOX_ARCHIVE_DAYS } from '@/lib/team/onboarding/contract'
import { briefError, log } from '@/lib/log'
import { SANDBOX_FAKE_CONTACTS, SANDBOX_SAMPLES, sandboxEventTimes } from './sandbox-fakes'

// SEEDING A TEAMMATE'S SANDBOX (LIVE-3783). Writes the fakes from ./sandbox-fakes.ts into one sandbox Space and
// remembers every id it wrote on spaces.preferences.sandboxSeed, so a reset removes exactly the seeded rows and
// never the teammate's own practice work. Nothing here sends anything: the seeded people live on example.test,
// and a sandbox's mail goes to its owner only (lib/spaces/sandbox-guard.ts, LIVE-3782).
//
// THE SYSTEM PROFILE writes what the teammate must act on (the reported post, its report, the support ticket),
// so a seeded row never ticks a teammate's own task: B7 wants their post, B21 their report, L7.1 their answer.
//
// Each step is best effort and logged: a sandbox missing its Deal is still a sandbox, and the reset fills gaps.

type Db = ReturnType<typeof createAdminClient>
// The seeded tables are typed loosely on purpose (several columns are newer than the generated types, ADR-246).
type Loose = {
  insert: (v: unknown) => { select: (c: string) => { single: () => Promise<{ data: { id: string } | null; error: unknown }> } } & Promise<{ error: unknown }>
  delete: () => { in: (c: string, v: string[]) => Promise<{ error: unknown }>; eq: (c: string, v: string) => Promise<{ error: unknown }> }
}
const from = (db: Db, table: string) => (db as unknown as { from: (t: string) => Loose }).from(table)

/** The ids one seeding wrote. Stored on the Space so a reset can remove exactly these. */
interface SandboxSeedIds {
  contactIds: string[]
  circleId: string | null
  eventIds: string[]
  journeyId: string | null
  postId: string | null
  reportId: string | null
  ticketId: string | null
  conversationId: string | null
  dealId: string | null
}

/** Read the seed ids off a Space's preferences, or null when it was never seeded. PURE. */
export function readSandboxSeed(preferences: unknown): SandboxSeedIds | null {
  const raw = preferences && typeof preferences === 'object' ? (preferences as Record<string, unknown>).sandboxSeed : null
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])
  return {
    contactIds: ids(r.contactIds),
    circleId: id(r.circleId),
    eventIds: ids(r.eventIds),
    journeyId: id(r.journeyId),
    postId: id(r.postId),
    reportId: id(r.reportId),
    ticketId: id(r.ticketId),
    conversationId: id(r.conversationId),
    dealId: id(r.dealId),
  }
}

async function systemProfileId(db: Db): Promise<string | null> {
  const { data } = await db.from('profiles').select('id').eq('is_system', true).eq('is_active', true).limit(1).maybeSingle()
  return (data as { id?: string } | null)?.id ?? null
}

async function step<T>(name: string, spaceId: string, run: () => Promise<T | null>): Promise<T | null> {
  try {
    return await run()
  } catch (err) {
    log.warn('sandbox.seed_step_failed', { step: name, spaceId, error: briefError(err) })
    return null
  }
}

async function insertId(db: Db, table: string, row: Record<string, unknown>): Promise<string | null> {
  const { data, error } = await from(db, table).insert(row).select('id').single()
  if (error || !data?.id) throw new Error(`${table}: ${briefError(error)}`)
  return data.id
}

/** Seed the fakes into a sandbox Space and remember what was written. Never throws. */
export async function seedSandbox(space: { id: string; slug: string }, ownerId: string, now: Date = new Date()): Promise<SandboxSeedIds> {
  const db = createAdminClient()
  const system = await step('system', space.id, () => systemProfileId(db))
  const tag = randomUUID().slice(0, 6)

  // 10 people on example.test, subscribed so a practice campaign reaches the owner's inbox (rewritten there).
  const contactIds: string[] = []
  for (const c of SANDBOX_FAKE_CONTACTS) {
    const id = await step('contact', space.id, () =>
      insertId(db, 'contacts', { space_id: space.id, email: c.email, display_name: c.name, consent_state: 'subscribed', source: 'sandbox_seed', meta: { sandbox: true } }),
    )
    if (id) contactIds.push(id)
  }

  // A draft Circle (hidden from discovery), the owner its host. Its events and board live inside it.
  const circle = await step('circle', space.id, () => createBlankCircleDraft({ profileId: ownerId, name: SANDBOX_SAMPLES.circle.name, spaceId: space.id }))
  const circleId = circle?.circleId ?? null

  // A one-off sample event and a weekly series, scoped to the Circle so they never reach a regional feed.
  const times = sandboxEventTimes(now)
  const eventIds: string[] = []
  if (circleId) {
    const base = { scope_type: 'circle', scope_id: circleId, scope_circle_id: circleId, space_id: space.id, host_space_id: space.id, host_id: ownerId, visibility: 'circle_only', status: 'published', attendance_mode: 'in_person', details: { sandbox: true } }
    const one = await step('event', space.id, () =>
      insertId(db, 'events', { ...base, slug: `${space.slug}-sample-event-${tag}`, title: SANDBOX_SAMPLES.event.title, description: SANDBOX_SAMPLES.event.description, starts_at: times.event.startsAt, ends_at: times.event.endsAt, recurrence_type: 'none' }),
    )
    if (one) eventIds.push(one)
    const series = await step('series', space.id, () =>
      insertId(db, 'events', { ...base, slug: `${space.slug}-sample-series-${tag}`, title: SANDBOX_SAMPLES.series.title, description: SANDBOX_SAMPLES.series.description, starts_at: times.series.startsAt, ends_at: times.series.endsAt, recurrence_type: 'weekly', recurrence_rule: SANDBOX_SAMPLES.series.rule }),
    )
    if (series) eventIds.push(series)
  }

  // A private draft Journey with one lesson.
  const journeyId = await step('journey', space.id, async () => {
    const id = await insertId(db, 'journey_plans', { slug: `${space.slug}-sample-journey-${tag}`, title: SANDBOX_SAMPLES.journey.title, space_id: space.id, author_id: ownerId, status: 'draft', visibility: 'private' })
    if (id) await insertId(db, 'journey_plan_items', { plan_id: id, block_type: 'lesson', title: 'Five quiet minutes', body: SANDBOX_SAMPLES.journey.lesson, sort_order: 0, est_minutes: 5 })
    return id
  })

  // A post on the Circle board with a pending report on it, both from the system profile.
  const postId = circleId && system
    ? await step('post', space.id, () => insertId(db, 'posts', { author_id: system, scope_id: circleId, scope_circle_id: circleId, scope_space_id: space.id, visibility: 'group', body: SANDBOX_SAMPLES.post }))
    : null
  const reportId = postId && system
    ? await step('report', space.id, () => insertId(db, 'reports', { reporter_id: system, target_type: 'post', target_id: postId, reason: 'spam', status: 'pending', details: `Practice report in ${space.slug}.` }))
    : null

  // A support ticket from the system profile, marked as practice, with its opening message.
  const ticketId = system
    ? await step('ticket', space.id, async () => {
        const id = await insertId(db, 'support_tickets', { profile_id: system, type: 'question', subject: SANDBOX_SAMPLES.ticket.subject, context: { sandboxSpaceId: space.id }, last_activity_at: now.toISOString() })
        if (id) await insertId(db, 'support_ticket_messages', { ticket_id: id, author_id: system, author_kind: 'system', body: SANDBOX_SAMPLES.ticket.body })
        return id
      })
    : null

  // A conversation with the first fake contact and one inbound message from them.
  const first = SANDBOX_FAKE_CONTACTS[0]
  const conversationId = contactIds[0]
    ? await step('conversation', space.id, async () => {
        const opened = await openOrGetConversation({ kind: 'crm', externalEmail: first.email, ownerProfileId: ownerId, subject: SANDBOX_SAMPLES.conversation.subject, contactId: contactIds[0], spaceId: space.id, forceNew: true, metadata: { sandbox: true } })
        if (!opened) return null
        await insertId(db, 'comms_messages', { conversation_id: opened.id, author_contact_id: contactIds[0], author_kind: 'contact', direction: 'inbound', channel: 'email', delivery_status: 'received', body: SANDBOX_SAMPLES.conversation.body })
        return opened.id
      })
    : null

  // An open Deal in the first open stage of the sandbox pipeline.
  const dealId = await step('deal', space.id, async () => {
    const stages = await getStages(space.id)
    const stage = stages.find((s) => s.kind === 'open') ?? stages[0]
    return insertId(db, 'crm_deals', { space_id: space.id, title: SANDBOX_SAMPLES.deal.title, contact_id: contactIds[1] ?? null, contact_name: SANDBOX_FAKE_CONTACTS[1].name, stage_id: stage?.id ?? null, status: 'open', owner_id: ownerId, created_by: ownerId, source: 'sandbox_seed' })
  })

  const ids: SandboxSeedIds = { contactIds, circleId, eventIds, journeyId, postId, reportId, ticketId, conversationId, dealId }
  if (!(await patchSpacePreferences(space.id, { sandboxSeed: ids }))) log.warn('sandbox.seed_ids_not_saved', { spaceId: space.id })
  return ids
}

/** Remove exactly the seeded rows (never the teammate's own practice work). Best effort, never throws. */
export async function clearSandboxSeed(spaceId: string, ids: SandboxSeedIds): Promise<void> {
  const db = createAdminClient()
  const drop = async (table: string, list: (string | null)[]) => {
    const keep = list.filter((x): x is string => !!x)
    if (!keep.length) return
    const { error } = await from(db, table).delete().in('id', keep)
    if (error) log.warn('sandbox.clear_failed', { spaceId, table, error: briefError(error) })
  }
  await drop('reports', [ids.reportId])
  await drop('posts', [ids.postId])
  await drop('support_tickets', [ids.ticketId])
  await drop('comms_conversations', [ids.conversationId])
  await drop('crm_deals', [ids.dealId])
  await drop('events', ids.eventIds)
  await drop('journey_plans', [ids.journeyId])
  await drop('circles', [ids.circleId])
  await drop('contacts', ids.contactIds)
}

const DAY_MS = 86_400_000

/**
 * THE 90-DAY CLOCK (owner 2026-12-14): a sandbox is archived SANDBOX_ARCHIVE_DAYS after its owner finished every
 * assigned onboarding track, read as their last check-off. Archived, not deleted: the owner can still be shown
 * it, and nothing public ever listed it. Bounded by `limit` Spaces per run. Never throws.
 */
export async function archiveFinishedSandboxes(now: Date, limit: number): Promise<{ checked: number; archived: number }> {
  let checked = 0
  let archived = 0
  try {
    const db = createAdminClient()
    const { data } = await db.from('spaces').select('id, owner_profile_id').eq('is_sandbox', true).eq('status', 'active').order('created_at').limit(limit)
    for (const row of (data as { id: string; owner_profile_id: string | null }[] | null) ?? []) {
      checked++
      if (!row.owner_profile_id) continue
      const mine = await getMyOnboarding(row.owner_profile_id, now)
      if (!mine.onTeam || !mine.progress.allDone || !mine.progress.lastCheckOffAt) continue
      if (now.getTime() - Date.parse(mine.progress.lastCheckOffAt) < SANDBOX_ARCHIVE_DAYS * DAY_MS) continue
      const { error } = await (db as unknown as { from: (t: string) => { update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> } } })
        .from('spaces').update({ status: 'archived' }).eq('id', row.id)
      if (error) log.warn('sandbox.archive_failed', { spaceId: row.id, error: briefError(error) })
      else archived++
    }
  } catch (err) {
    log.warn('sandbox.archive_run_failed', { error: briefError(err) })
  }
  return { checked, archived }
}
