import 'server-only'
// EVERY EMAIL A SPACE SENT (LIVE-4975). The Emails list read only campaigns, so an owner who wrote to people one
// at a time (the Message box on a contact, a reply in a thread) or through a sequence opened Sent and saw
// "Nothing here yet". This reads the two other places a send is recorded, both pinned to space_id:
//   • one-to-one emails: outbound email messages in the Space's conversations that are not a sequence's own
//     thread (a campaign sent to one person also opens a thread; the pure core drops those against the campaign);
//   • sequence emails: how many people each step went to and when it last went, from the enrollments
//     (sentSteps in sequence-step-stats.ts says how a send is counted).
// The page that calls it is gated on managing the Space. FAIL-SAFE: a failed read gives no rows, never an error.

import { createAdminClient } from '@/lib/supabase/admin'
import { sentSteps, type StatsEnrollment } from '@/lib/spaces/sequence-step-stats'
import type { SpaceDripSequence } from '@/lib/spaces/automation-types'
import type { ListDirectSend, StepSends } from '@/lib/spaces/email-list-core'

type Row = Record<string, unknown>
const PAGE = 1000
const MAX_PAGES = 20
const IN_CHUNK = 100
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = () => createAdminClient() as any

async function pages(build: () => { range: (a: number, b: number) => PromiseLike<{ data: Row[] | null; error: unknown }> }): Promise<Row[] | null> {
  const out: Row[] = []
  for (let p = 0; p < MAX_PAGES; p++) {
    const { data, error } = await build().range(p * PAGE, p * PAGE + PAGE - 1)
    if (error || !data) return null
    out.push(...data)
    if (data.length < PAGE) break
  }
  return out
}

export interface SentHistory {
  direct: ListDirectSend[]
  steps: Map<string, StepSends>
}

/** The Space's one-to-one sends and each sequence step's send count. */
export async function loadSentHistory(spaceId: string, sequences: readonly SpaceDripSequence[]): Promise<SentHistory> {
  const empty: SentHistory = { direct: [], steps: new Map() }
  if (!spaceId) return empty
  try {
    const enrollments = await pages(() =>
      db().from('space_drip_enrollments').select('id, sequence_id, status, current_step, context, conversation_id, created_at, last_sent_at').eq('space_id', spaceId).order('id', { ascending: true }),
    )
    const dripThreads = new Set((enrollments ?? []).map((e) => str(e.conversation_id)).filter((x): x is string => !!x))
    if (!enrollments) return empty // a sequence's threads cannot be told apart: no rows rather than wrong ones
    return { direct: await directSends(spaceId, dripThreads), steps: stepSends(sequences, enrollments) }
  } catch {
    return empty
  }
}

function stepSends(sequences: readonly SpaceDripSequence[], rows: Row[]): Map<string, StepSends> {
  const out = new Map<string, StepSends>()
  const bySeq = new Map<string, Row[]>()
  for (const r of rows) {
    const k = String(r.sequence_id)
    bySeq.set(k, [...(bySeq.get(k) ?? []), r])
  }
  for (const seq of sequences) {
    const emails = seq.steps.filter((s) => s.kind !== 'condition')
    const orders = emails.map((s) => s.order)
    const idOf = new Map(emails.map((s) => [s.order, s.id]))
    for (const r of bySeq.get(seq.id) ?? []) {
      const e: StatsEnrollment = {
        id: String(r.id),
        status: str(r.status),
        current_step: typeof r.current_step === 'number' ? r.current_step : null,
        context: r.context,
        conversation_id: str(r.conversation_id),
        created_at: str(r.created_at),
      }
      const got = sentSteps(e, orders, seq.mode === 'personal')
      const lastOrder = got.size ? Math.max(...got.keys()) : null
      for (const [order, at] of got) {
        const id = idOf.get(order)
        if (!id) continue
        const when = at ?? (order === lastOrder ? str(r.last_sent_at) : null)
        const cur = out.get(id) ?? { sent: 0, lastSentAt: null }
        cur.sent++
        if (when && (!cur.lastSentAt || when > cur.lastSentAt)) cur.lastSentAt = when
        out.set(id, cur)
      }
    }
  }
  return out
}

async function directSends(spaceId: string, dripThreads: Set<string>): Promise<ListDirectSend[]> {
  const convs = await pages(() =>
    db().from('comms_conversations').select('id, subject, external_email').eq('space_id', spaceId).not('last_outbound_at', 'is', null).order('id', { ascending: true }),
  )
  if (!convs) return []
  const mine = convs.filter((c) => !dripThreads.has(String(c.id)))
  const byId = new Map(mine.map((c) => [String(c.id), c]))
  const ids = [...byId.keys()]
  const out: ListDirectSend[] = []
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const msgs = await pages(() =>
      db()
        .from('comms_messages')
        .select('id, conversation_id, occurred_at, created_at')
        .in('conversation_id', ids.slice(i, i + IN_CHUNK))
        .eq('direction', 'outbound')
        .eq('channel', 'email')
        .eq('is_internal', false)
        .order('id', { ascending: true }),
    )
    if (!msgs) return []
    for (const m of msgs) {
      const c = byId.get(String(m.conversation_id))
      const at = str(m.occurred_at) ?? str(m.created_at)
      if (!c || !at) continue
      out.push({ id: String(m.id), conversationId: String(c.id), subject: str(c.subject) ?? '', to: str(c.external_email), at })
    }
  }
  return out
}
