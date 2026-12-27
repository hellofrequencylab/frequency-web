import 'server-only'

// SEND ON ITS OWN, THE IO (EMAIL-140). What the drip runner and the Autopilot page read and write so that an
// Autopilot email sent without asking keeps the promises of the switch sheet (lib/spaces/autopilot-own-rules.ts):
// 25 a day per Space, never 8 PM to 7 AM in the Space's zone, and back to Ask me first on its own when 4 of the last
// 20 bounced. Sends are counted from space_drip_enrollments.last_sent_at, which the runner now stamps on every
// Autopilot send (one ledger for the cap and the bounce look-back).
//
// authz-delegated: the runner passes the Space id of a claimed enrollment; the page and the action pass a Space id
// they already gated (requireAutomationEditor). Every read and write binds that space_id. FAIL-CLOSED for sending:
// an unreadable count or zone waits an hour rather than sending past a limit.

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'
import { BOUNCE_WINDOW, localDayStart, ownWait, tooManyBounces, yesTally } from '@/lib/spaces/autopilot-own-rules'

type Row = Record<string, unknown>
type Res = PromiseLike<{ data: Row[] | Row | null; error: unknown; count?: number | null }>
interface Q extends Res {
  eq: (c: string, v: string) => Q
  in: (c: string, v: readonly string[]) => Q
  not: (c: string, op: string, v: null) => Q
  gte: (c: string, v: string) => Q
  order: (c: string, o: { ascending: boolean }) => Q
  limit: (n: number) => Q
  maybeSingle: () => Res
}
const db = () =>
  createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string, o?: { count: 'exact'; head: true }) => Q
      update: (p: Row) => Q
    }
  }
const rows = (d: Row[] | Row | null): Row[] => (Array.isArray(d) ? d : d ? [d] : [])
const RECHECK_MS = 3_600_000

/** This Space's Autopilot sequence ids, or null on a read error. */
async function autopilotSequenceIds(spaceId: string): Promise<string[] | null> {
  const { data, error } = await db().from('space_drip_sequences').select('id').eq('space_id', spaceId).not('autopilot_kind', 'is', null)
  return error ? null : rows(data).map((r) => String(r.id))
}

/** The addresses of the most recent Autopilot sends, newest first. */
async function recentSends(spaceId: string, ids: readonly string[]): Promise<string[] | null> {
  if (ids.length === 0) return []
  const { data, error } = await db()
    .from('space_drip_enrollments')
    .select('email')
    .eq('space_id', spaceId)
    .in('sequence_id', ids)
    .not('last_sent_at', 'is', null)
    .order('last_sent_at', { ascending: false })
    .limit(BOUNCE_WINDOW)
  return error ? null : rows(data).map((r) => String(r.email ?? '').toLowerCase())
}

/** True when too many recent Autopilot emails bounced (a bounce or spam report put the address on the list). */
export async function autopilotBouncing(spaceId: string): Promise<boolean> {
  try {
    const ids = await autopilotSequenceIds(spaceId)
    const recent = ids ? await recentSends(spaceId, ids) : null
    if (!recent || recent.length === 0) return false
    const { data, error } = await db().from('email_suppressions').select('email, reason, space_id').in('email', recent)
    if (error) return false
    const bad = new Set(
      rows(data)
        .filter((r) => (r.space_id === null || r.space_id === spaceId) && /bounce|complain|spam/i.test(String(r.reason ?? '')))
        .map((r) => String(r.email).toLowerCase()),
    )
    return tooManyBounces(recent, (e) => bad.has(e))
  } catch {
    return false
  }
}

/** Put every Autopilot sequence of this Space in one mode. True when the write landed. */
export async function setAutopilotMode(spaceId: string, mode: 'auto' | 'ask'): Promise<boolean> {
  try {
    const { error } = await db()
      .from('space_drip_sequences')
      .update({ approval_mode: mode })
      .eq('space_id', spaceId)
      .not('autopilot_kind', 'is', null)
    return !error
  } catch {
    return false
  }
}

/** How the owner answered recent Autopilot emails, for the switch sheet. */
export async function autopilotYesTally(spaceId: string): Promise<{ yes: number; answered: number }> {
  try {
    const ids = await autopilotSequenceIds(spaceId)
    if (!ids || ids.length === 0) return { yes: 0, answered: 0 }
    const { data } = await db()
      .from('space_drip_enrollments')
      .select('context')
      .eq('space_id', spaceId)
      .in('sequence_id', ids)
      .order('updated_at', { ascending: false })
      .limit(50)
    return yesTally(rows(data).map((r) => r.context))
  } catch {
    return { yes: 0, answered: 0 }
  }
}

/** Per-pass cache, so a pass reads each Space's zone, count and bounce state once and keeps the count current. */
export type OwnCache = Map<string, { timeZone: string | null; sentToday: number; stopped: boolean }>

/**
 * The runner's gate for an Autopilot email that sends on its own. Returns when to look again (quiet hours, today's
 * 25 used, an unreadable count), 'stopped' when bounces just switched the Space back to Ask me first, or null to send.
 */
export async function autopilotOwnGate(spaceId: string, now: Date, cache: OwnCache): Promise<Date | 'stopped' | null> {
  let state = cache.get(spaceId)
  if (!state) {
    try {
      const { data: space } = await db().from('spaces').select('time_zone').eq('id', spaceId).maybeSingle()
      const timeZone = typeof (space as Row | null)?.time_zone === 'string' ? String((space as Row).time_zone) : null
      const ids = await autopilotSequenceIds(spaceId)
      if (!ids) return new Date(now.getTime() + RECHECK_MS)
      const { count, error } = await db()
        .from('space_drip_enrollments')
        .select('id', { count: 'exact', head: true })
        .eq('space_id', spaceId)
        .in('sequence_id', ids)
        .gte('last_sent_at', localDayStart(now, timeZone).toISOString())
      if (error) return new Date(now.getTime() + RECHECK_MS)
      const stopped = await autopilotBouncing(spaceId)
      if (stopped) {
        await setAutopilotMode(spaceId, 'ask')
        log.warn('cron.space_drips.autopilot_stopped_itself', { spaceId })
      }
      state = { timeZone, sentToday: count ?? 0, stopped }
      cache.set(spaceId, state)
    } catch (err) {
      log.error('cron.space_drips.autopilot_gate_failed', { spaceId, error: briefError(err) })
      return new Date(now.getTime() + RECHECK_MS)
    }
  }
  if (state.stopped) return 'stopped'
  return ownWait({ now, timeZone: state.timeZone, sentToday: state.sentToday, jitterMs: Math.floor(Math.random() * 45 * 60_000) })
}

/** Stamp an Autopilot send on its enrollment (the ledger the cap and the bounce look-back count). */
export async function stampAutopilotSend(spaceId: string, enrollmentId: string, cache: OwnCache): Promise<void> {
  try {
    await db().from('space_drip_enrollments').update({ last_sent_at: new Date().toISOString() }).eq('id', enrollmentId).eq('space_id', spaceId)
  } catch {
    // best-effort: a lost stamp undercounts one send toward the 25.
  }
  const state = cache.get(spaceId)
  if (state) state.sentToday += 1
}
