// ONE SEND HISTORY PER PERSON (EMAIL-088, contact audit 2026-11-19 finding 5). Campaigns, the persona nurture,
// the automatic follow-ups and the launch emails are four systems with four logs, so nobody could answer "what did
// this person get from us, and why". This is the merge: every log's rows for one address become the same line
// (when, what, why, how it stops), newest first. PURE: lib/crm/person.ts reads the rows, this shapes them.

import { LIFECYCLE_EMAILS } from '@/lib/lifecycle/registry'

type SendStream = 'campaign' | 'nurture' | 'automatic' | 'launch'

export interface SendHistoryEntry {
  /** Stable across streams, for a list key. */
  id: string
  at: string
  stream: SendStream
  /** What went out, in plain words: a subject, a sequence name, an automatic email's label. */
  what: string
  /** Why this person got it. */
  why: string
  /** How it stops for this person. */
  stop: string
  /** A word for the row's state: sent, queued, failed, skipped, active, finished. */
  status: string
}

interface SendHistoryRows {
  campaigns: ReadonlyArray<{ id: string; created_at: string; status: string; error: string | null; subject: string | null; topic: string | null; segment: string | null }>
  nurture: ReadonlyArray<{ id: string; enrolled_at: string; last_sent_at: string | null; status: string; next_step_order: number; persona: string; sequence_name: string | null }>
  lifecycle: ReadonlyArray<{ id: string; kind: string; sent_at: string }>
  launch: ReadonlyArray<{ id: string; trigger_kind: string; sent_at: string; message_ref: string | null }>
}

const LIFECYCLE_BY_KIND = new Map(LIFECYCLE_EMAILS.map((e) => [e.kind, e]))

const STOP_MARKETING = 'The unsubscribe link in the email, or Email preferences'
const STOP_AUTOMATIC = 'Email preferences, or it ends by itself once the trigger passes'

const words = (s: string): string => s.replace(/[_-]+/g, ' ').trim()

/** The streams that already have their own line, so the cap's reservation for them is not a second one. */
const RESERVATION_ONLY_KINDS: ReadonlySet<string> = new Set(['campaign', 'nurture_step', 'launch_comeback', 'launched_welcome'])

/** Merge the four logs into one list, newest first. Total: a row with no usable time is left out. */
export function mergeSendHistory(rows: SendHistoryRows): SendHistoryEntry[] {
  const out: SendHistoryEntry[] = []

  for (const r of rows.campaigns) {
    out.push({
      id: `campaign:${r.id}`,
      at: r.created_at,
      stream: 'campaign',
      what: r.subject?.trim() || 'A campaign with no subject',
      why: r.segment ? `In the ${words(r.segment)} audience${r.topic ? `, topic ${words(r.topic)}` : ''}` : 'Picked by hand for this send',
      stop: STOP_MARKETING,
      status: r.error ? 'failed' : words(r.status),
    })
  }

  for (const r of rows.nurture) {
    const sent = Math.max(0, r.next_step_order - 1)
    out.push({
      id: `nurture:${r.id}`,
      at: r.last_sent_at ?? r.enrolled_at,
      stream: 'nurture',
      what: `${r.sequence_name?.trim() || 'Persona nurture'}: ${sent} ${sent === 1 ? 'step' : 'steps'} sent`,
      why: `Asked for it at /start as ${words(r.persona)}`,
      stop: 'Unsubscribing ends the sequence',
      status: words(r.status),
    })
  }

  for (const r of rows.lifecycle) {
    if (RESERVATION_ONLY_KINDS.has(r.kind)) continue
    const def = LIFECYCLE_BY_KIND.get(r.kind)
    out.push({
      id: `automatic:${r.id}`,
      at: r.sent_at,
      stream: 'automatic',
      what: def?.label ?? words(r.kind),
      why: def?.trigger ?? 'An automatic follow-up',
      stop: STOP_AUTOMATIC,
      status: 'sent',
    })
  }

  for (const r of rows.launch) {
    const def = LIFECYCLE_BY_KIND.get(r.trigger_kind.startsWith('comeback') ? 'launch_comeback' : 'launched_welcome')
    out.push({
      id: `launch:${r.id}`,
      at: r.sent_at,
      stream: 'launch',
      what: `${def?.label ?? 'Launch email'} (${words(r.trigger_kind)})`,
      why: def?.trigger ?? 'Started a Space launch',
      stop: STOP_AUTOMATIC,
      // A claimed skip keeps its reason in message_ref (an opt-out is never re-asked), so it is not a send.
      status: r.message_ref?.startsWith('skipped:') ? `skipped: ${words(r.message_ref.slice('skipped:'.length))}` : 'sent',
    })
  }

  return out
    .filter((e) => Number.isFinite(Date.parse(e.at)))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

const STREAM_LABEL: Record<SendStream, string> = {
  campaign: 'Campaign',
  nurture: 'Nurture',
  automatic: 'Automatic',
  launch: 'Launch',
}

export function sendStreamLabel(stream: SendStream): string {
  return STREAM_LABEL[stream]
}
