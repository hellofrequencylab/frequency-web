// THE MORNING DIGEST, the send half (Phase 4 of the unified Projects, Calendar and Team plan; owner ruling
// 2026-12-01: tags and hand-overs arrive at once, everything else rolls into one morning digest). Once a
// day, each teammate of an active Space gets their own Today (Mine) by email and push: what is overdue, due
// today, tagged, waiting on others and waiting on a decision, and how many quiet project notes came in.
// The pure composing is lib/work/today-digest-core.ts; the grouping is the one needs-you model Today draws.
//
// Behind TODAY_DIGEST_ENABLED (envFlag, off by default; docs/RUNBOOKS.md "Morning digest"). While it is on,
// the calendar-holds sweep stops sending its own overdue to-do push (lib/calendar/hold-lapse.ts), so the
// digest is the one morning note.
//
// Hard boundaries:
//   • READ + COMPOSE only. It never changes a to-do, a project or a notice.
//   • Email goes through resolveSendGate (consent + suppression) and the durable outbox, one a day per
//     address, logged in lifecycle_send_log under `today_digest` (a daily work report, outside the
//     member cap like the owner brief). Push routes through the notification registry (`today.digest`,
//     lifecycle), so the person's own push switch decides.
//   • FAIL-SAFE: one bad recipient never stops the run, and the run never throws.
//
// server-only: the service-role client is for a cron with no session. Every id it reads comes from the
// database, never from a browser, and each person's digest holds only the Spaces they are on the team of.
import 'server-only'

import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailShell, listUnsubscribeHeaders } from '@/lib/email'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { buildUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { routeNotification } from '@/lib/notifications/router'
import { releaseLifecycleSend, reserveLifecycleSend } from '@/lib/lifecycle/cap-io'
import { PLAN_COLS, mapPlanRow, type SpacePlan } from '@/lib/calendar/plans'
import { listTasks } from '@/lib/crm/tasks'
import { getSpaceTeam } from '@/lib/spaces/content-data'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { envFlag } from '@/lib/env/string'
import { log } from '@/lib/log'
import { palette } from '@/lib/theme/palette'
import { buildNeedsYou, type NeedsYouPerson, type NeedsYouSpaceInput, type NeedsYouTagInput } from './needs-you-core'
import { buildTodayDigest, pickDigestRecipients, requestAnswer, type AnsweredRequest, type RequestRow, type TodayDigest } from './today-digest-core'
import { plansPlaceHref } from '@/lib/calendar/plans-place'
import { OPEN_TASK_STATUSES } from '@/lib/crm/tasks-core'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'

/** The switch. Off, the cron answers `skipped` and the calendar-holds overdue push keeps running. */
export function todayDigestEnabled(): boolean {
  return envFlag('TODAY_DIGEST_ENABLED')
}

const TAG_WINDOW_MS = 30 * 86_400_000
const NOTE_WINDOW_MS = 24 * 60 * 60 * 1000
const NOTICE_CHUNK = 300

type Admin = ReturnType<typeof createAdminClient>

interface DigestSpace {
  id: string
  slug: string
  name: string
  timeZone: string | null
  ownerProfileId: string | null
}

interface SpaceWork {
  input: NeedsYouSpaceInput
  team: NeedsYouPerson[]
}

interface TodayDigestRunResult {
  candidates: number
  sent: number
  quiet: number
  errors: number
  /** People with a digest to send who did not fit in this run. Above zero, the run was cut off. */
  deferred: number
}

/** The few reads this file chains over tables the generated types do not carry yet (crm_tasks), kept
 *  to the calls it makes. */
type Query = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> & {
  eq: (c: string, v: string) => Query
  is: (c: string, v: null) => Query
  in: (c: string, v: readonly string[]) => Query
  or: (f: string) => Query
  limit: (n: number) => Query
}
const loose = (admin: Admin) => admin as unknown as { from: (t: string) => { select: (c: string) => Query } }

/** Active Spaces with at least one open to-do or live project: the only ones with anything to say. */
async function spacesWithWork(admin: Admin): Promise<DigestSpace[]> {
  const db = loose(admin)
  const [tasks, plans] = await Promise.all([
    db.from('crm_tasks').select('space_id').in('status', OPEN_TASK_STATUSES).limit(5000),
    db.from('space_plans').select('space_id').is('archived_at', null).limit(5000),
  ])
  const rows = [...(tasks.data ?? []), ...(plans.data ?? [])] as { space_id: string | null }[]
  const ids = [...new Set(rows.flatMap((r) => (r.space_id ? [r.space_id] : [])))]
  if (ids.length === 0) return []
  const { data } = await db.from('spaces').select('id, slug, name, brand_name, time_zone, owner_profile_id').in('id', ids.slice(0, 1000)).eq('status', 'active')
  return ((data ?? []) as Record<string, string | null>[]).map((s) => ({
    id: String(s.id),
    slug: String(s.slug),
    name: s.brand_name || s.name || 'Your Space',
    timeZone: s.time_zone ?? null,
    ownerProfileId: s.owner_profile_id ?? null,
  }))
}

/** One Space's projects, open to-dos and team, in the needs-you model's shape. */
async function readSpaceWork(admin: Admin, space: DigestSpace, now: Date): Promise<SpaceWork> {
  const [plansRes, tasks, team] = await Promise.all([
    loose(admin).from('space_plans').select(PLAN_COLS).eq('space_id', space.id).is('archived_at', null).limit(500),
    listTasks({ spaceId: space.id, status: 'open', limit: 500 }),
    getSpaceTeam(space.id),
  ])
  const plans: SpacePlan[] = ((plansRes.data ?? []) as Parameters<typeof mapPlanRow>[0][]).map(mapPlanRow)
  return {
    input: {
      space: { id: space.id, slug: space.slug, name: space.name },
      today: dayKeyIn(space.timeZone, now),
      plans,
      tasks,
      // No session here to read which Productions went public, so the digest counts none as waiting to
      // publish: that decision shows on Today itself, where the calendar reads it properly.
      publishedPlanIds: plans.filter((p) => p.stage === 'production').map((p) => p.id),
    },
    team: team.map((m) => ({ id: m.profileId, name: m.name, avatarUrl: m.avatarUrl })),
  }
}

/** Unread tags (last 30 days) and quiet project notes (last 24 hours) for every recipient, in one read. */
async function readNotices(admin: Admin, profileIds: string[], now: Date): Promise<{ tags: Map<string, NeedsYouTagInput[]>; notes: Map<string, number> }> {
  const tags = new Map<string, NeedsYouTagInput[]>()
  const notes = new Map<string, number>()
  // 300 ids a read keeps the request line short however many teammates there are.
  for (let i = 0; i < profileIds.length; i += NOTICE_CHUNK) await readNoticeChunk(admin, profileIds.slice(i, i + NOTICE_CHUNK), now, tags, notes)
  return { tags, notes }
}

async function readNoticeChunk(admin: Admin, profileIds: string[], now: Date, tags: Map<string, NeedsYouTagInput[]>, notes: Map<string, number>): Promise<void> {
  try {
    const { data, error } = await admin
      .from('notifications')
      .select('id, recipient_id, type, reference_id, actor_id, body, created_at')
      .in('recipient_id', profileIds)
      .in('type', ['mention', 'plan_comment'])
      .eq('reference_type', 'plan')
      .is('read_at', null)
      .is('archived_at', null)
      .gte('created_at', new Date(now.getTime() - TAG_WINDOW_MS).toISOString())
      .limit(5000)
    if (error) {
      log.warn('work.today_digest.notices_failed', { db_error: error.message })
      return
    }
    const noteSince = now.getTime() - NOTE_WINDOW_MS
    for (const n of data ?? []) {
      if (!n.reference_id) continue
      if (n.type === 'mention') {
        const list = tags.get(n.recipient_id) ?? []
        list.push({ id: n.id, planId: n.reference_id, actorId: n.actor_id, body: n.body, createdAt: n.created_at ?? now.toISOString() })
        tags.set(n.recipient_id, list)
      } else if (n.created_at && Date.parse(n.created_at) >= noteSince) {
        notes.set(n.recipient_id, (notes.get(n.recipient_id) ?? 0) + 1)
      }
    }
  } catch (err) {
    log.warn('work.today_digest.notices_failed', { error: err instanceof Error ? err.message : String(err) })
  }
}

/**
 * LIVE-3994: the Feature requests each recipient filed that were answered in the last NOTE_WINDOW_MS (one
 * digest ago): accepted (with who owns it), not now, or won't do. Read in one pass over the requests these
 * people filed. A failed read answers empty: the digest still goes, it just leaves the answers out.
 */
async function readAnsweredRequests(admin: Admin, profileIds: string[], now: Date, people: Record<string, NeedsYouPerson>, slugOf: Map<string, string>): Promise<Map<string, AnsweredRequest[]>> {
  const out = new Map<string, AnsweredRequest[]>()
  if (profileIds.length === 0) return out
  const sinceMs = now.getTime() - NOTE_WINDOW_MS
  const since = new Date(sinceMs).toISOString()
  try {
    const db = loose(admin)
    const rows: Record<string, unknown>[] = []
    for (let i = 0; i < profileIds.length; i += NOTICE_CHUNK) {
      const { data, error } = await db
        .from('space_plans')
        .select('id, space_id, title, created_by, owner_profile_id, accepted_at, archived_at, status')
        .eq('target_kind', 'feature')
        .in('created_by', profileIds.slice(i, i + NOTICE_CHUNK))
        .or(`accepted_at.gte.${since},archived_at.gte.${since}`)
        .limit(2000)
      if (error) {
        log.warn('work.today_digest.requests_failed', { db_error: error.message })
        return out
      }
      rows.push(...((data ?? []) as Record<string, unknown>[]))
    }
    // A declined request's Space may have no other work, so it is not in the run's Space list: read its slug.
    const missing = [...new Set(rows.map((r) => String(r.space_id)).filter((id) => !slugOf.has(id)))]
    if (missing.length) {
      const { data } = await db.from('spaces').select('id, slug').in('id', missing.slice(0, 1000))
      for (const sp of (data ?? []) as { id: string; slug: string }[]) slugOf.set(String(sp.id), String(sp.slug))
    }
    for (const r of rows) {
      const row: RequestRow = {
        id: String(r.id),
        title: String(r.title ?? 'Your request'),
        createdBy: (r.created_by as string | null) ?? null,
        ownerProfileId: (r.owner_profile_id as string | null) ?? null,
        acceptedAt: (r.accepted_at as string | null) ?? null,
        archivedAt: (r.archived_at as string | null) ?? null,
        status: (r.status as string | null) ?? null,
      }
      const answer = requestAnswer(row, sinceMs)
      const slug = slugOf.get(String(r.space_id))
      if (!answer || !row.createdBy || !slug) continue
      const list = out.get(row.createdBy) ?? []
      list.push({
        planId: row.id,
        title: row.title,
        answer,
        ownerName: answer === 'accepted' && row.ownerProfileId ? people[row.ownerProfileId]?.name ?? null : null,
        href: plansPlaceHref(slug, { plan: row.id }),
      })
      out.set(row.createdBy, list)
    }
  } catch (err) {
    log.warn('work.today_digest.requests_failed', { error: err instanceof Error ? err.message : String(err) })
  }
  return out
}

/** Who already has today's digest, from the send log (empty while the lifecycle cap is off, since nothing
 *  is logged then). A failed read answers empty: sendOne's own key still stops a second send. */
async function sentToday(admin: Admin, now: Date): Promise<Set<string>> {
  const day = now.toISOString().slice(0, 10)
  try {
    // A test copy logs under the same kind on its own key (`today_digest_test:`), so read the key, not the kind alone.
    const { data, error } = await admin.from('lifecycle_send_log').select('profile_id, dedupe_key').eq('kind', 'today_digest').gte('sent_at', `${day}T00:00:00.000Z`).limit(5000)
    if (error) return new Set()
    const rows = (data ?? []) as { profile_id: string | null; dedupe_key: string | null }[]
    return new Set(rows.flatMap((r) => (r.profile_id && r.dedupe_key === `today_digest:${r.profile_id}:${day}` ? [r.profile_id] : [])))
  } catch {
    return new Set()
  }
}

interface Composed {
  digest: TodayDigest
  todayUrl: string
}

/** One person's digest from the work already read, or null when there is nothing to say. Pure. */
function composeFor(profileId: string, spaces: SpaceWork[], people: Record<string, NeedsYouPerson>, notices: { tags: NeedsYouTagInput[]; notes: number; answered: AnsweredRequest[] }): Composed | null {
  if (spaces.length === 0) return null
  const inputs = spaces.map((s) => ({ ...s.input, tags: notices.tags }))
  const model = buildNeedsYou({ spaces: inputs, people }, profileId, 'mine')
  const home = spaces.find((s) => model.sections.some((sec) => sec.rows.some((r) => r.space.id === s.input.space.id))) ?? spaces[0]
  const todayUrl = `${BASE_URL}/spaces/${home.input.space.slug}/settings/today`
  const digest = buildTodayDigest(model, { quietNotes: notices.notes, baseUrl: BASE_URL, todayUrl, answeredRequests: notices.answered })
  return digest ? { digest, todayUrl } : null
}

/** A profile's send address, through its auth user. Null when there is none. */
async function emailFor(admin: Admin, profileId: string): Promise<string | null> {
  try {
    const { data } = await admin.from('profiles').select('auth_user_id').eq('id', profileId).maybeSingle()
    const authId = (data as { auth_user_id?: string | null } | null)?.auth_user_id
    if (!authId) return null
    const { data: user } = await admin.auth.admin.getUserById(authId)
    const email = user?.user?.email ?? null
    return email && email.includes('@') ? email : null
  } catch {
    return null
  }
}

/** The send-ready email: the member shell, with the per-recipient unsubscribe in the footer. */
function digestEmailHtml(bodyHtml: string, unsubscribeUrl: string): string {
  return emailShell(bodyHtml, {
    text: `You're getting this because you're on a Space team on Frequency. <a href="${unsubscribeUrl}" style="color:${palette.textMuted};">Stop the morning digest</a> or manage emails any time.`,
    unsubscribe: false,
  })
}

/** Send one person the digest composed for them. Never throws. */
async function sendOne(admin: Admin, profileId: string, composed: Composed, now: Date, test = false): Promise<'sent' | 'quiet' | 'error'> {
  try {
    const { digest, todayUrl } = composed

    // One a day per person: the log key dedupes a second fire on the same UTC day for email and push both.
    const email = await emailFor(admin, profileId)
    // A test send (runbook gate step 2) keys on its own prefix, so it never uses up the person's real morning.
    const capKey = `${test ? 'today_digest_test' : 'today_digest'}:${profileId}:${now.toISOString().slice(0, 10)}`
    const reservation = await reserveLifecycleSend(admin, { recipient: email ?? `profile:${profileId}`, profileId, kind: 'today_digest', dedupeKey: capKey, now })
    if (reservation === 'duplicate') return 'quiet'
    if (reservation !== 'reserved') return 'error'

    let delivered = 0
    // Email goes first and carries the day key into the queue, whose unique index holds it to one a day even with
    // LIFECYCLE_CAP_ENABLED off (reserveLifecycleSend then writes nothing). A repeat fire stops here, before the push.
    if (email) {
      const gate = await resolveSendGate(profileId, 'email', 'lifecycle', { email })
      if (gate.allowed) {
        const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId, category: 'lifecycle' })
        const queued = await enqueueEmail({
          to: email,
          subject: digest.subject,
          html: digestEmailHtml(digest.html, unsubscribeUrl),
          text: `${digest.text}\nStop the morning digest or manage emails: ${unsubscribeUrl}\n`,
          headers: listUnsubscribeHeaders(unsubscribeUrl),
          tags: [{ name: 'today_digest', value: '1' }],
        }, { dedupeKey: capKey })
        if (!queued.enqueued) return 'quiet'
        delivered += 1
      }
    }

    const push = await routeNotification('today.digest', { profileId }, { title: digest.subject, body: digest.lead, url: todayUrl, tag: 'today-digest' })
    delivered += push.enqueuedCount
    if (delivered === 0) {
      // Nothing left the building (every channel switched off): free the key so the log stays true.
      await releaseLifecycleSend(admin, capKey)
      return 'quiet'
    }
    return 'sent'
  } catch (err) {
    log.warn('work.today_digest.send_failed', { error: err instanceof Error ? err.message : String(err) })
    return 'error'
  }
}

/**
 * The daily worker the cron calls. At most `limit` digests sent per run, and it stops on the clock. The
 * cap counts only people with something to send who have not had today's (pickDigestRecipients), and
 * anyone left over is counted in `deferred` and logged. With `only`, it sends one
 * teammate a test copy on its own key, switch on or off (docs/RUNBOOKS.md "Morning digest", gate step 2).
 * Never throws.
 */
export async function runTodayDigests(
  opts: { now?: Date; limit?: number; exhausted?: () => boolean; only?: string } = {},
): Promise<TodayDigestRunResult> {
  const out: TodayDigestRunResult = { candidates: 0, sent: 0, quiet: 0, errors: 0, deferred: 0 }
  const now = opts.now ?? new Date()
  const limit = Math.max(1, opts.limit ?? 300)
  const exhausted = opts.exhausted ?? (() => false)
  try {
    const admin = createAdminClient()
    const spaces = await spacesWithWork(admin)
    const work = await Promise.all(spaces.map((s) => readSpaceWork(admin, s, now)))

    // Who is on which team: the Space's admins, moderators and editors, plus its owner.
    const bySpace = new Map(spaces.map((s, i) => [s.id, work[i]]))
    const teamOf = new Map<string, Set<string>>()
    const people: Record<string, NeedsYouPerson> = {}
    for (const s of spaces) {
      const w = bySpace.get(s.id)!
      const ids = new Set(w.team.map((p) => p.id))
      if (s.ownerProfileId) ids.add(s.ownerProfileId)
      for (const p of w.team) people[p.id] ??= p
      for (const id of ids) {
        const set = teamOf.get(id) ?? new Set<string>()
        set.add(s.id)
        teamOf.set(id, set)
      }
    }
    // `only` is the test send: one teammate, on a test key, so the real run that morning still goes out.
    const recipients = opts.only ? [...teamOf.keys()].filter((id) => id === opts.only) : [...teamOf.keys()]
    out.candidates = recipients.length
    const notices = await readNotices(admin, recipients, now)
    const answered = await readAnsweredRequests(admin, recipients, now, people, new Map(spaces.map((s) => [s.id, s.slug])))
    const noticesOf = (id: string) => ({ tags: notices.tags.get(id) ?? [], notes: notices.notes.get(id) ?? 0, answered: answered.get(id) ?? [] })
    const spacesOf = (id: string) => [...(teamOf.get(id) ?? [])].flatMap((sid) => (bySpace.has(sid) ? [bySpace.get(sid)!] : []))

    // Compose everyone first (no reads: the work is already in hand), so the cap is spent only on people
    // with a digest to send who have not had today's. A test send ignores the log: it has its own key.
    const sent = opts.only ? new Set<string>() : await sentToday(admin, now)
    const composed = new Map<string, Composed>()
    for (const id of recipients) {
      if (sent.has(id)) continue
      const c = composeFor(id, spacesOf(id), people, noticesOf(id))
      if (c) composed.set(id, c)
    }
    const pick = pickDigestRecipients(recipients.map((id) => ({ profileId: id, hasDigest: composed.has(id), alreadySent: sent.has(id) })), limit)
    out.quiet = pick.quiet
    out.deferred = pick.deferred

    let done = 0
    for (const profileId of pick.send) {
      if (exhausted()) break
      const res = await sendOne(admin, profileId, composed.get(profileId)!, now, Boolean(opts.only))
      out[res === 'sent' ? 'sent' : res === 'quiet' ? 'quiet' : 'errors'] += 1
      done += 1
    }
    // Cut off by the clock: the people not reached count as deferred too.
    out.deferred += pick.send.length - done
    if (out.deferred > 0) log.warn('work.today_digest.deferred', { deferred: out.deferred, candidates: out.candidates })
  } catch (err) {
    log.warn('work.today_digest.run_failed', { error: err instanceof Error ? err.message : String(err) })
  }
  return out
}
