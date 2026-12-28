// EACH STEP WITH ITS RESULTS, THE PURE HALF (EMAIL-188, screen D6c). For every email in a sequence: how many people
// it went to, how many clicked one of its links, and how many replied after it. No I/O.
//
// Where each number comes from (no new column, no migration):
//   • Sent: the runner stamps context.step_sent[<step order>] = <time> on every personal send from EMAIL-188 on.
//     Older personal enrollments only carry context.last_step_sent, so every email up to that one counts as sent
//     (a personal sequence goes in order). A Space mode enrollment without stamps counts the steps it has passed.
//   • Clicked: a personal step's links are /q short links titled "Outreach <enrollment> step <n> ..." (EMAIL-127),
//     so a click names its step. Clicks inside two minutes of the send are mail scanners and never count.
//   • Replied: the first reply in the enrollment's conversation after it started goes to the last email sent
//     before it. Each person counts once.

import { isLikelyMailScannerClick } from '@/lib/spaces/drip-click'

export interface StepStat {
  sent: number
  clicked: number
  replied: number
}

export interface StatsEnrollment {
  id: string
  status: string | null
  current_step: number | null
  context: unknown
  conversation_id: string | null
  created_at: string | null
}

const isoOrNull = (v: unknown): string | null => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null)

/** The emails one enrollment got, by step order, with the send time when it is known. Pure. */
export function sentSteps(e: StatsEnrollment, emailOrders: readonly number[], personal: boolean): Map<number, string | null> {
  const out = new Map<number, string | null>()
  const ctx = e.context && typeof e.context === 'object' ? (e.context as Record<string, unknown>) : {}
  const stamped = ctx.step_sent && typeof ctx.step_sent === 'object' ? (ctx.step_sent as Record<string, unknown>) : {}
  for (const [k, v] of Object.entries(stamped)) {
    const order = Number(k)
    if (Number.isInteger(order) && emailOrders.includes(order)) out.set(order, isoOrNull(v))
  }
  const last = typeof ctx.last_step_sent === 'number' ? ctx.last_step_sent : null
  if (last !== null) {
    for (const o of emailOrders) if (o <= last && !out.has(o)) out.set(o, o === last ? isoOrNull(ctx.last_step_sent_at) : null)
  } else if (!personal && out.size === 0) {
    const cur = typeof e.current_step === 'number' ? e.current_step : null
    for (const o of emailOrders) if (e.status === 'done' || (cur !== null && o < cur)) out.set(o, null)
  }
  return out
}

/** The step a reply at `at` answers: the last email sent before it (an unknown send time counts as before). Pure. */
export function replyStep(sent: Map<number, string | null>, at: string): number | null {
  const t = Date.parse(at)
  const orders = [...sent.keys()].sort((a, b) => b - a)
  for (const o of orders) {
    const s = sent.get(o)
    if (!s || Date.parse(s) <= t) return o
  }
  return null
}

export function sequenceStepStats(input: {
  steps: readonly { id: string; stepOrder: number; kind?: string | null }[]
  personal: boolean
  enrollments: readonly StatsEnrollment[]
  /** Replies in the enrollments' conversations (inbound messages). */
  replies: readonly { conversationId: string; at: string }[]
  /** Clicks on step links, from the short links' titles. */
  clicks: readonly { enrollmentId: string; stepOrder: number; linkCreatedAt: string | null; at: string }[]
}): Record<string, StepStat> {
  const emails = input.steps.filter((s) => s.kind !== 'condition')
  const orders = emails.map((s) => s.stepOrder)
  const idOf = new Map(emails.map((s) => [s.stepOrder, s.id]))
  const stats: Record<string, StepStat> = {}
  for (const s of emails) stats[s.id] = { sent: 0, clicked: 0, replied: 0 }
  const sentBy = new Map<string, Map<number, string | null>>()
  for (const e of input.enrollments) {
    const got = sentSteps(e, orders, input.personal)
    sentBy.set(e.id, got)
    for (const o of got.keys()) stats[idOf.get(o) as string].sent++
  }
  // A reply only counts once the enrollment has started (a lead's conversation can be older than the sequence).
  const repliesAfter = new Map<string, string[]>()
  for (const r of input.replies) {
    const list = repliesAfter.get(r.conversationId) ?? []
    list.push(r.at)
    repliesAfter.set(r.conversationId, list)
  }
  for (const e of input.enrollments) {
    if (!e.conversation_id) continue
    const start = e.created_at ? Date.parse(e.created_at) : Number.NEGATIVE_INFINITY
    const at = (repliesAfter.get(e.conversation_id) ?? []).filter((x) => Date.parse(x) >= start).sort((a, b) => Date.parse(a) - Date.parse(b))[0]
    if (!at) continue
    const o = replyStep(sentBy.get(e.id) ?? new Map(), at)
    if (o !== null) stats[idOf.get(o) as string].replied++
  }
  const seen = new Set<string>()
  for (const c of input.clicks) {
    const id = idOf.get(c.stepOrder)
    if (!id || !sentBy.has(c.enrollmentId) || isLikelyMailScannerClick(c.linkCreatedAt, c.at)) continue
    const key = `${c.enrollmentId}:${c.stepOrder}`
    if (seen.has(key)) continue
    seen.add(key)
    stats[id].clicked++
  }
  return stats
}

/** "11 clicked" on a step card, or null before anyone got it. Pure. */
export function stepCardLine(s: StepStat | undefined): string | null {
  if (!s || s.sent === 0) return null
  return `${s.clicked.toLocaleString('en-US')} clicked`
}
