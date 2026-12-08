// THE DEALS LIST'S FACTS, the server half (LIVE-3195). For every Deal on a Space: where it came from,
// the email, what they do, the stage and the dates that matter (added, last emailed, next scheduled
// send, next booking). Send truth is email_events (memory: never outreach_sends status). The pure rules
// live in lib/crm/deal-facts-core.ts. FAIL-SAFE: any read that errors leaves that fact blank, never the page.
import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { CrmDeal, CrmStage } from '@/lib/crm/pipeline-core'
import { compareDealFacts, dealAboutLine, dealSourceLabel, firstEmailIn, pickNext, stageRanks, type DealFacts } from './deal-facts-core'

type Row = Record<string, unknown>
const CHUNK = 150

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK))
  return out
}

async function rows(run: () => PromiseLike<{ data: unknown }>): Promise<Row[]> {
  try {
    const { data } = await run()
    return (data as Row[] | null) ?? []
  } catch {
    return []
  }
}

function latest(map: Map<string, string>, key: string, at: unknown) {
  if (typeof at !== 'string') return
  const cur = map.get(key)
  if (!cur || at > cur) map.set(key, at)
}

function soonest(map: Map<string, string>, key: string, at: unknown) {
  if (typeof at !== 'string') return
  const cur = map.get(key)
  if (!cur || at < cur) map.set(key, at)
}

/** Every Deal's facts keyed by deal id, plus the deal ids in list order. */
export async function loadDealFacts(
  spaceId: string,
  deals: readonly CrmDeal[],
  stages: readonly CrmStage[],
  now: Date,
): Promise<{ byDeal: Record<string, DealFacts>; order: string[] }> {
  if (deals.length === 0) return { byDeal: {}, order: [] }
  const db = createAdminClient()
  const dealIds = deals.map((d) => d.id)
  const contactIds = [...new Set(deals.map((d) => d.contact_id).filter((x): x is string => Boolean(x)))]

  const [planRows, contactRows, activityRows] = await Promise.all([
    Promise.all(chunks(dealIds).map((ids) => rows(() => db.from('space_plans').select('deal_id, notes, due_on, start_on').eq('space_id', spaceId).in('deal_id', ids)))).then((r) => r.flat()),
    Promise.all(chunks(contactIds).map((ids) => rows(() => db.from('contacts').select('id, email, meta').in('id', ids)))).then((r) => r.flat()),
    Promise.all(chunks(dealIds).map((ids) => rows(() => db.from('crm_activities').select('deal_id, kind, created_at').eq('kind', 'email').in('deal_id', ids)))).then((r) => r.flat()),
  ])

  const planByDeal = new Map(planRows.map((p) => [String(p.deal_id), p] as const))
  const contactById = new Map(contactRows.map((c) => [String(c.id), c] as const))

  // Each Deal's email: its contact's, else the first one written in its notes.
  const emailByDeal = new Map<string, string>()
  const huntByDeal = new Map<string, string>()
  for (const d of deals) {
    const c = d.contact_id ? contactById.get(d.contact_id) : undefined
    const email = (typeof c?.email === 'string' && c.email ? c.email.toLowerCase() : null) ?? firstEmailIn(planByDeal.get(d.id)?.notes as string | null)
    if (email) emailByDeal.set(d.id, email)
    const hunt = (c?.meta as { flowweb?: { hunt?: unknown } } | null)?.flowweb?.hunt
    if (typeof hunt === 'string' && hunt) huntByDeal.set(d.id, hunt)
  }
  const emails = [...new Set(emailByDeal.values())]
  const nowIso = now.toISOString()

  const [sentRows, dripRows, bookingRows] = await Promise.all([
    Promise.all(chunks(emails).map((list) => rows(() => db.from('email_events').select('email, created_at').eq('event_type', 'sent').in('email', list)))).then((r) => r.flat()),
    Promise.all(chunks(emails).map((list) => rows(() => db.from('space_drip_enrollments').select('email, contact_id, next_run_at, last_sent_at, status').eq('status', 'enrolled').in('email', list)))).then((r) => r.flat()),
    Promise.all(
      chunks(emails).map((list) =>
        rows(() => db.from('space_bookings').select('guest_email, starts_at, status').in('guest_email', list).in('status', ['pending', 'confirmed']).gte('starts_at', nowIso)),
      ),
    ).then((r) => r.flat()),
  ])

  const lastSentByEmail = new Map<string, string>()
  for (const e of sentRows) latest(lastSentByEmail, String(e.email).toLowerCase(), e.created_at)
  const nextSendByEmail = new Map<string, string>()
  for (const e of dripRows) {
    const key = String(e.email).toLowerCase()
    latest(lastSentByEmail, key, e.last_sent_at)
    if (typeof e.next_run_at === 'string' && e.next_run_at >= nowIso) soonest(nextSendByEmail, key, e.next_run_at)
  }
  const bookingByEmail = new Map<string, string>()
  for (const b of bookingRows) soonest(bookingByEmail, String(b.guest_email).toLowerCase(), b.starts_at)
  const loggedByDeal = new Map<string, string>()
  for (const a of activityRows) latest(loggedByDeal, String(a.deal_id), a.created_at)

  const ranks = stageRanks(stages)
  const stageById = new Map(stages.map((s) => [s.id, s] as const))
  const byDeal: Record<string, DealFacts> = {}
  for (const d of deals) {
    const email = emailByDeal.get(d.id) ?? null
    const plan = planByDeal.get(d.id)
    const stage = d.stage_id ? stageById.get(d.stage_id) : undefined
    const sent = email ? lastSentByEmail.get(email) : undefined
    const logged = loggedByDeal.get(d.id)
    const lastEmailedAt = sent && logged ? (sent > logged ? sent : logged) : (sent ?? logged ?? null)
    const nextSendAt = email ? (nextSendByEmail.get(email) ?? null) : null
    const nextMeetingAt = email ? (bookingByEmail.get(email) ?? null) : null
    const next = pickNext(
      [
        { at: nextMeetingAt, label: 'Booking' },
        { at: nextSendAt, label: 'Next email' },
        { at: (plan?.due_on as string | null) ?? null, label: 'Due' },
        { at: d.expected_close_date, label: 'Close by' },
      ],
      now,
    )
    byDeal[d.id] = {
      dealId: d.id,
      source: dealSourceLabel(d.source, huntByDeal.get(d.id)),
      email,
      about: dealAboutLine(plan?.notes as string | null, huntByDeal.get(d.id)),
      stage: stage?.name ?? 'No stage',
      stageRank: stage ? (ranks.get(stage.id) ?? 99) : 99,
      addedAt: d.created_at,
      lastEmailedAt,
      nextSendAt,
      nextMeetingAt,
      nextAt: next.at,
      nextLabel: next.label,
    }
  }
  const order = Object.values(byDeal).sort(compareDealFacts).map((f) => f.dealId)
  return { byDeal, order }
}
