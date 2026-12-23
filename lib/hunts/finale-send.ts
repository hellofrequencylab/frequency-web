import 'server-only'
import { boundRpc } from '@/lib/supabase/bound-rpc'
import { createAdminClient } from '@/lib/supabase/admin'
import { boundRpc } from '@/lib/supabase/bound-rpc'
import { log } from '@/lib/log'
import { enqueue } from '@/lib/queue/outbox'
import { routeNotification } from '@/lib/notifications/router'
import { profileAccountEmail } from '@/lib/profiles/account-email'
import { buildHuntFinishedEmail } from '@/lib/email'
import { FINALE_NOTICE_CONSUMERS, type FinaleNoticeConsumer } from './finale-notice'

/**
 * The finale notice senders (FH-031V). The finish writer queues one Hunt outbox row per channel
 * (lib/hunts/finale-notice.ts); this drains them. Each row is leased through hunt_outbox_lease, handed
 * to the notification router (so the member's own in-app or email switch, suppression and mutes
 * decide), then completed with hunt_outbox_complete or failed with hunt_outbox_fail, which backs off
 * and dead-letters on its own. The router writes a durable job on the main outbox, keyed on the
 * row's semantic key, so a retried lease never tells anyone twice.
 *
 * Words approved by the owner 2026-11-30 (decision card "Approve as written"). Only the worker
 * route calls this, and only with HUNTS_WORKER_ENABLED (and HUNTS_ENABLED) on.
 */

type Admin = ReturnType<typeof createAdminClient>

type OutboxRow = {
  id: string
  consumer: string
  semantic_key: string
  lease_token: string | null
  payload: { run_id?: unknown; version_id?: unknown; event_id?: unknown; profile_id?: unknown } | null
}

type SendOutcome = { sent: number; quiet: number; failed: number; skipped: number }

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** What one finale row needs to be told, or why it cannot be. Pure over its inputs. */
export function finaleFacts(row: OutboxRow): { profileId: string; versionId: string; eventId: string } | { skip: string } {
  const profileId = text(row.payload?.profile_id)
  const versionId = text(row.payload?.version_id)
  const eventId = text(row.payload?.event_id)
  if (!profileId) return { skip: 'no profile on the run' }
  if (!versionId || !eventId) return { skip: 'payload missing version or event' }
  return { profileId, versionId, eventId }
}

async function readTitles(admin: Admin, versionId: string, eventId: string): Promise<{ trailTitle: string; eventTitle: string }> {
  const db = admin as unknown as {
    from: (t: string) => { select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message: string } | null }> } } }
  }
  const [version, event] = await Promise.all([
    db.from('hunt_versions').select('trail_title:policy->trail->>title').eq('id', versionId).maybeSingle(),
    db.from('events').select('title').eq('id', eventId).maybeSingle(),
  ])
  if (version.error) throw new Error(`trail title unreadable: ${version.error.message}`)
  if (event.error) throw new Error(`event title unreadable: ${event.error.message}`)
  return {
    trailTitle: text(version.data?.trail_title) ?? 'your Trail',
    eventTitle: text(event.data?.title) ?? 'the finale',
  }
}

/** Send one leased row on its channel. Answers how many channel jobs the router wrote (0 = the member's switch said no). */
async function sendOne(admin: Admin, consumer: FinaleNoticeConsumer, row: OutboxRow, facts: { profileId: string; versionId: string; eventId: string }): Promise<number> {
  const { trailTitle, eventTitle } = await readTitles(admin, facts.versionId, facts.eventId)
  const deps = { enqueueJob: async (kind: string, payload: Record<string, unknown>) => void (await enqueue(kind, payload, { dedupeKey: `${row.semantic_key}:${kind}` })) }
  if (consumer === 'finale_inapp') {
    const routed = await routeNotification('hunt.finished_inapp', { profileId: facts.profileId }, { profileId: facts.profileId, trailTitle }, {}, deps)
    return routed.enqueuedCount
  }
  const to = await profileAccountEmail(facts.profileId)
  if (!to) return 0
  const email = buildHuntFinishedEmail({ to, recipientProfileId: facts.profileId, trailTitle, eventTitle })
  const routed = await routeNotification('hunt.finished_email', { profileId: facts.profileId, email: to }, { email }, {}, deps)
  return routed.enqueuedCount
}

/** Lease and send up to `limit` finale rows per channel. Never throws: a row that errors is failed back to the outbox. */
export async function drainFinaleNotices(limit: number, exhausted: () => boolean): Promise<SendOutcome> {
  const admin = createAdminClient()
  const rpc = boundRpc<(fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>>(admin)
  const out: SendOutcome = { sent: 0, quiet: 0, failed: 0, skipped: 0 }
  for (const consumer of FINALE_NOTICE_CONSUMERS) {
    if (exhausted()) break
    const leased = await rpc('hunt_outbox_lease', { p_consumer: consumer, p_limit: limit, p_lease_seconds: 120 })
    if (leased.error) {
      out.failed += 1
      log.error('hunts.finale_notice.lease_failed', { consumer, db_error: leased.error.message })
      continue
    }
    for (const row of (leased.data as OutboxRow[] | null) ?? []) {
      if (exhausted()) break
      const facts = finaleFacts(row)
      try {
        let ref: string
        if ('skip' in facts) {
          out.skipped += 1
          ref = `skipped: ${facts.skip}`
        } else {
          const n = await sendOne(admin, consumer, row, facts)
          if (n > 0) out.sent += 1
          else out.quiet += 1
          ref = n > 0 ? 'routed' : 'quiet'
        }
        const done = await rpc('hunt_outbox_complete', { p_id: row.id, p_lease_token: row.lease_token, p_provider_ref: ref })
        if (done.error) throw new Error(`complete failed: ${done.error.message}`)
      } catch (err) {
        out.failed += 1
        const message = err instanceof Error ? err.message : String(err)
        log.warn('hunts.finale_notice.send_failed', { consumer, outbox_id: row.id, error: message })
        await rpc('hunt_outbox_fail', { p_id: row.id, p_lease_token: row.lease_token, p_error: message.slice(0, 500) })
      }
    }
  }
  return out
}
