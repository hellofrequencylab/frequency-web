// ONE SEQUENCES BUILDER, THE PURE HALF (EMAIL-166, plan 4.5, screens D6 / P7). A sequence reads top to bottom
// as what starts it, each email with the wait before it, and the stop rules that apply to every step. No IO,
// so it is unit-tested; the builder (components/spaces/automation/sequence-builder.tsx) only draws it.
import type { SpaceAutomationRule, SpaceAutomationTrigger, SpaceDripSequence } from './automation-types'

/** What starts a sequence, in the owner's words. */
export const TRIGGER_WORDS: Record<SpaceAutomationTrigger, string> = {
  'contact.created': 'When someone new lands in your contacts',
  'member.joined': 'When someone joins a membership',
  'rsvp.created': 'When someone saves a seat at your event',
  'booking.created': 'When someone books a time with you',
  'space.followed': 'When someone follows your Space',
}

/** The one condition a sequence can branch on (EMAIL-167, lib/spaces/drip-condition.ts). */
export const CONDITION_LABEL = 'If they RSVP to anything'

/** The stop rules every step carries. The seams that stop an enrollment (drip-enroll.ts stopDripEnrollments). */
export const STOP_RULE = 'Stops when they reply, book, claim their event, unsubscribe, bounce or mark it as spam.'

export type FlowItem =
  | { kind: 'trigger'; label: string; started: 'trigger' | 'hand' }
  | { kind: 'wait'; label: string; hours: number }
  | { kind: 'email'; n: number; stepId: string; subject: string; enabled: boolean }
  | { kind: 'condition'; stepId: string; order: number; skipTo: number | null; label: string; yes: string; later: { order: number; label: string }[] }
  | { kind: 'stop'; label: string }

/** "Sends right away", "Wait 5 hours", "Wait 1 day", "Wait 2 days and 3 hours". Pure. */
export function waitLabel(hours: number): string {
  const h = Math.max(0, Math.round(hours))
  if (h === 0) return 'Sends right away'
  const days = Math.floor(h / 24)
  const rest = h % 24
  const d = days ? `${days} ${days === 1 ? 'day' : 'days'}` : ''
  const r = rest ? `${rest} ${rest === 1 ? 'hour' : 'hours'}` : ''
  return `Wait ${[d, r].filter(Boolean).join(' and ')}`
}

/** The sequence, top to bottom. Rules that enroll into it name what starts it; none means it is started by hand. */
export function buildSequenceFlow(seq: Pick<SpaceDripSequence, 'id' | 'steps'>, rules: readonly SpaceAutomationRule[]): FlowItem[] {
  const starts = rules.filter((r) => r.enabled && r.sequenceId === seq.id).map((r) => TRIGGER_WORDS[r.triggerEvent])
  const unique = [...new Set(starts)]
  const items: FlowItem[] = [
    unique.length
      ? { kind: 'trigger', label: unique.join(', or '), started: 'trigger' }
      : { kind: 'trigger', label: 'Started by you, for the people you pick', started: 'hand' },
  ]
  const steps = [...seq.steps].sort((a, b) => a.order - b.order)
  // Emails are numbered on their own, so a check between them never takes a number (EMAIL-167).
  const number = new Map<number, number>()
  steps.filter((s) => s.kind !== 'condition').forEach((s, i) => number.set(s.order, i + 1))
  for (const s of steps) {
    if (s.kind === 'condition') {
      const later = steps.filter((x) => x.kind !== 'condition' && x.order > s.order).map((x) => ({ order: x.order, label: `Email ${number.get(x.order)}` }))
      const target = s.skipTo ? later.find((x) => x.order >= (s.skipTo ?? 0)) : undefined
      items.push({
        kind: 'condition',
        stepId: s.id,
        order: s.order,
        skipTo: s.skipTo ?? null,
        label: CONDITION_LABEL,
        yes: target ? `Yes: skip to ${target.label}. No: keep going.` : 'Yes: they are done. No: keep going.',
        later,
      })
      continue
    }
    items.push({ kind: 'wait', label: waitLabel(s.delayHours), hours: s.delayHours })
    items.push({ kind: 'email', n: number.get(s.order) ?? 0, stepId: s.id, subject: s.subject, enabled: s.enabled })
  }
  items.push({ kind: 'stop', label: STOP_RULE })
  return items
}

/** EMAIL-181 (D6): who is in a sequence now, and which email each person waits for. A live row (enrolled or
 *  sending) waits for the first switched-on email at or after its current step (the runner's own pick). Pure. */
export function sequencePeople(
  steps: Pick<SpaceDripSequence['steps'][number], 'id' | 'order' | 'enabled' | 'kind'>[],
  rows: readonly { status: string | null; current_step: number | null }[],
): { inIt: number; waiting: Record<string, number> } {
  const emails = steps.filter((s) => s.kind !== 'condition' && s.enabled !== false).sort((a, b) => a.order - b.order)
  const waiting: Record<string, number> = {}
  let inIt = 0
  for (const r of rows) {
    if (r.status !== 'enrolled' && r.status !== 'sending') continue
    inIt++
    const next = emails.find((s) => s.order >= (r.current_step ?? 0))
    if (next) waiting[next.id] = (waiting[next.id] ?? 0) + 1
  }
  return { inIt, waiting }
}
