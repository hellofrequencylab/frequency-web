// OUTREACH MAILBOXES, THE TABLE (EMAIL-107). Server-only. The Google Workspace inboxes founder cold outreach
// sends from (outreach_mailboxes, service role only: no member session ever reads it; the drip runner and
// the reply-sync cron are crons). This module reads the inboxes and RESERVES a send slot on one before the
// send, so two overlapping drip passes can never take an inbox past today's cap: the reservation is a
// conditional update that re-asserts the count it read, and only one pass's update can match.

import { createAdminClient } from '@/lib/supabase/admin'
import {
  OUTREACH_HEALTH_WINDOW_DAYS,
  outreachInboxView,
  pacificDate,
  pickOutreachMailbox,
  type OutreachInboxView,
  type OutreachMailboxSlot,
} from '@/lib/comms/outreach-gmail-core'

/** One outreach_mailboxes row as this module reads it. */
export interface OutreachMailboxRow {
  id: string
  address: string
  display_name: string | null
  active: boolean
  warmup_started_on: string | null
  daily_cap: number
  sent_on: string | null
  sent_today: number
  last_history_id: string | null
}

const COLS = 'id, address, display_name, active, warmup_started_on, daily_cap, sent_on, sent_today, last_history_id'

type Q = {
  select: (c: string, o?: { count: 'exact'; head: boolean }) => Q
  update: (p: Record<string, unknown>) => Q
  eq: (c: string, v: unknown) => Q
  gte: (c: string, v: string) => Q
  is: (c: string, v: null) => Q
  in: (c: string, v: string[]) => Q
  order: (c: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: unknown }>
  then: Promise<{ data: Record<string, unknown>[] | null; error: unknown; count?: number | null }>['then']
}

/** The untyped handle: outreach_mailboxes is newer than the generated types. */
function table(name: string): Q {
  return (createAdminClient() as unknown as { from: (t: string) => Q }).from(name)
}

/** Every inbox (or the active ones), by address. Null on a read fault, so a caller can tell "none" from
 *  "could not read". */
export async function listOutreachMailboxes(opts: { activeOnly?: boolean } = {}): Promise<OutreachMailboxRow[] | null> {
  try {
    let q = table('outreach_mailboxes').select(COLS)
    if (opts.activeOnly) q = q.eq('active', true)
    const { data, error } = await q.order('address', { ascending: true })
    if (error) return null
    return (data ?? []) as unknown as OutreachMailboxRow[]
  } catch {
    return null
  }
}

/** A row as the pure pick reads it: today's count is 0 when it was stamped on an older day. */
function mailboxSlot(row: OutreachMailboxRow, today: string): OutreachMailboxSlot {
  return {
    id: row.id,
    address: row.address,
    displayName: row.display_name,
    warmupStartedOn: row.warmup_started_on,
    dailyCap: row.daily_cap,
    sentToday: row.sent_on === today ? row.sent_today : 0,
  }
}

type MailboxClaim =
  | { kind: 'ok'; mailbox: OutreachMailboxSlot; day: string }
  /** The follow-up's own inbox has no room today: wait for tomorrow's window. */
  | { kind: 'full' }
  /** No active inbox has room today. */
  | { kind: 'none' }
  /** The table could not be read or written: wait and look again. */
  | { kind: 'fault' }

/**
 * Reserve one send on an inbox for today (Pacific): pick (lib/comms/outreach-gmail-core.ts) then count it
 * with a conditional update that re-asserts the day and count it read. A lost race re-reads and tries
 * again, three times at most. A reserved slot that then fails to send is handed back with
 * releaseOutreachMailbox.
 */
export async function claimOutreachMailbox(now: Date, preferred?: string | null): Promise<MailboxClaim> {
  const day = pacificDate(now)
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows = await listOutreachMailboxes({ activeOnly: true })
    if (!rows) return { kind: 'fault' }
    const pick = pickOutreachMailbox(rows.map((r) => mailboxSlot(r, day)), day, preferred)
    if (pick === 'full') return { kind: 'full' }
    if (!pick) return { kind: 'none' }
    const row = rows.find((r) => r.id === pick.id) as OutreachMailboxRow
    try {
      let q = table('outreach_mailboxes')
        .update({ sent_on: day, sent_today: pick.sentToday + 1 })
        .eq('id', pick.id)
        .eq('active', true)
        .eq('sent_today', row.sent_today)
      q = row.sent_on ? q.eq('sent_on', row.sent_on) : q.is('sent_on', null)
      const { data, error } = await q.select('id').maybeSingle()
      if (error) return { kind: 'fault' }
      if (data) return { kind: 'ok', mailbox: { ...pick, sentToday: pick.sentToday + 1 }, day }
    } catch {
      return { kind: 'fault' }
    }
  }
  return { kind: 'fault' }
}

/** Hand back a slot reserved on `day` whose send did not go. Best-effort: a lost release under-sends by one
 *  for the rest of the day, which is the safe direction. */
export async function releaseOutreachMailbox(id: string, day: string, sentAfterClaim: number): Promise<void> {
  try {
    await table('outreach_mailboxes')
      .update({ sent_today: Math.max(0, sentAfterClaim - 1) })
      .eq('id', id)
      .eq('sent_on', day)
      .eq('sent_today', sentAfterClaim)
      .select('id')
      .maybeSingle()
  } catch {
    /* best-effort */
  }
}

// ── The reply sync (EMAIL-108) ─────────────────────────────────────────────────────────────────────

/** Move an inbox's sync cursor (null keeps it) and stamp when it last synced. Best-effort. */
export async function saveOutreachMailboxCursor(id: string, historyId: string | null): Promise<void> {
  try {
    await table('outreach_mailboxes')
      .update({ ...(historyId ? { last_history_id: historyId } : {}), last_synced_at: new Date().toISOString() })
      .eq('id', id)
      .select('id')
      .maybeSingle()
  } catch {
    /* best-effort: the next run reads from the old cursor and the message dedupe absorbs the repeat */
  }
}

/**
 * The conversation a message in an outreach inbox belongs to: the one whose outbound message this inbox sent
 * on the same Gmail thread (the sender stores gmail_thread_id and outreach_mailbox in comms_messages
 * metadata), else the one holding a Message-ID the message answers (In-Reply-To / References). Only an
 * outbound message this same inbox sent counts, on both paths, so mail that is not a reply to this inbox's
 * own send never lands in a conversation. Null when nothing matches or on a read fault.
 */
export async function findOutreachConversationId(input: {
  mailbox: string
  threadId: string
  replyTo: string[]
}): Promise<string | null> {
  try {
    const byThread = await table('comms_messages')
      .select('conversation_id')
      .eq('direction', 'outbound')
      .eq('metadata->>gmail_thread_id', input.threadId)
      .eq('metadata->>outreach_mailbox', input.mailbox.toLowerCase())
      .limit(1)
    const hit = (byThread.data ?? [])[0]
    if (!byThread.error && hit?.conversation_id) return String(hit.conversation_id)
    const ids = input.replyTo.filter((x) => /^<[^<>\s]+>$/.test(x)).slice(0, 20)
    if (ids.length === 0) return null
    const byId = await table('comms_messages')
      .select('conversation_id')
      .eq('direction', 'outbound')
      .eq('metadata->>outreach_mailbox', input.mailbox.toLowerCase())
      .in('external_message_id', ids)
      .limit(1)
    const row = (byId.data ?? [])[0]
    return !byId.error && row?.conversation_id ? String(row.conversation_id) : null
  } catch {
    return null
  }
}

/** The email_events type a permanent bounce on an outreach inbox is recorded under (EMAIL-109). Its own
 *  type, so Resend's email.bounced stats never count Gmail-lane mail. */
export const OUTREACH_BOUNCE_EVENT = 'outreach.bounced'

/**
 * EMAIL-109: one inbox's sends and permanent bounces since `sinceIso`. Sends are the outbound messages it
 * sent (comms_messages metadata.outreach_mailbox, which the sender stamps); bounces are the outreach.bounced
 * events the reply sync records for it. Null on any read fault, so a caller never pauses on a guess.
 */
export async function readOutreachMailboxHealth(address: string, sinceIso: string): Promise<{ sent: number; bounced: number } | null> {
  try {
    const addr = address.toLowerCase()
    const [sent, bounced] = await Promise.all([
      table('comms_messages')
        .select('id', { count: 'exact', head: true })
        .eq('direction', 'outbound')
        .eq('metadata->>outreach_mailbox', addr)
        .gte('created_at', sinceIso),
      table('email_events')
        .select('id', { count: 'exact', head: true })
        .eq('event_type', OUTREACH_BOUNCE_EVENT)
        .eq('payload->>outreach_mailbox', addr)
        .gte('created_at', sinceIso),
    ])
    if (sent.error || bounced.error || typeof sent.count !== 'number' || typeof bounced.count !== 'number') return null
    return { sent: sent.count, bounced: bounced.count }
  } catch {
    return null
  }
}

/** EMAIL-223 (D9 "See the 6 addresses"): the addresses that bounced on one inbox since `sinceIso`, newest first,
 *  at most 50. Staff-only panel (the caller is the staff-gated Settings read). Empty on a read fault. */
export async function readOutreachMailboxBounces(address: string, sinceIso: string): Promise<string[]> {
  try {
    const { data, error } = await table('email_events')
      .select('email, created_at')
      .eq('event_type', OUTREACH_BOUNCE_EVENT)
      .eq('payload->>outreach_mailbox', address.toLowerCase())
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(50)
    if (error || !data) return []
    return [...new Set((data as { email: string | null }[]).map((r) => (r.email ?? '').trim().toLowerCase()).filter(Boolean))]
  } catch {
    return []
  }
}

/** EMAIL-109: stop an inbox sending (active = false). Turning it back on is a person's call, after a look at
 *  why it bounced. True when the row changed. */
export async function pauseOutreachMailbox(id: string): Promise<boolean> {
  try {
    const { data, error } = await table('outreach_mailboxes').update({ active: false }).eq('id', id).eq('active', true).select('id')
    return !error && (data ?? []).length > 0
  } catch {
    return false
  }
}

/** EMAIL-112: every inbox for the Automations panel, with today's sends and its last 14 days of bounces.
 *  Null when the inbox list cannot be read; a bounce read fault leaves that inbox's counts null. */
export async function loadOutreachInboxPanel(now: Date = new Date()): Promise<OutreachInboxView[] | null> {
  const rows = await listOutreachMailboxes()
  if (!rows) return null
  const today = pacificDate(now)
  const since = new Date(now.getTime() - OUTREACH_HEALTH_WINDOW_DAYS * 86_400_000).toISOString()
  const [health, bounced] = await Promise.all([
    Promise.all(rows.map((r) => readOutreachMailboxHealth(r.address, since))),
    Promise.all(rows.map((r) => (r.active ? Promise.resolve([] as string[]) : readOutreachMailboxBounces(r.address, since)))),
  ])
  return rows.map((r, i) => ({
    ...outreachInboxView(
      {
        id: r.id,
        address: r.address,
        active: r.active,
        warmupStartedOn: r.warmup_started_on,
        dailyCap: r.daily_cap,
        sentToday: r.sent_on === today ? r.sent_today : 0,
      },
      health[i],
      today,
    ),
    ...(bounced[i].length ? { bounced: bounced[i] } : {}),
  }))
}

/** EMAIL-112: turn a paused inbox back on (active = true). The caller checks who may. True when the row
 *  changed. */
export async function resumeOutreachMailbox(id: string): Promise<boolean> {
  try {
    const { data, error } = await table('outreach_mailboxes').update({ active: true }).eq('id', id).eq('active', false).select('id')
    return !error && (data ?? []).length > 0
  } catch {
    return false
  }
}
