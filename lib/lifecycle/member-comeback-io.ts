import 'server-only'
// THE MEMBER COME-BACK NOTES (LIVE-3271), the IO half. Rides the hourly lifecycle-triggers cron. Reads members who
// joined in the last seven days and have a home region, drops anyone who has said Going, asks the pure rule
// (lib/lifecycle/member-comeback.ts) which note is due, and sends it through the same guarantees as "This week":
// the one send gate (preference + lifecycle consent + suppression), the cross-email cap, and a cron_run_markers
// claim BEFORE the send so a re-fired run cannot double-send. An empty week near them sends nothing.

import { createAdminClient } from '@/lib/supabase/admin'
import { enqueueEmail, emailShell, listUnsubscribeHeaders } from '@/lib/email'
import { buildUnsubscribeUrl } from '@/lib/unsubscribe-tokens'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { releaseLifecycleSend, reserveLifecycleSend } from '@/lib/lifecycle/cap-io'
import { groupEventsByRegion } from '@/lib/this-week'
import { listRegions, listUpcomingPublicEventsByRegion, recipientEmail } from '@/lib/this-week-reads'
import { briefError, log } from '@/lib/log'
import {
  MEMBER_COMEBACK_KIND,
  memberComebackDue,
  memberComebackKey,
  renderMemberComeback,
  type MemberComebackStep,
} from './member-comeback'

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com'
const UNIQUE_VIOLATION = '23505'

type MarkerClient = {
  from: (table: 'cron_run_markers') => {
    insert: (row: { key: string }) => PromiseLike<{ error: { code?: string; message: string } | null }>
    delete: () => { eq: (col: 'key', value: string) => PromiseLike<{ error: { message: string } | null }> }
    select: (cols: 'key') => { in: (col: 'key', values: string[]) => PromiseLike<{ data: { key: string }[] | null; error: { message: string } | null }> }
  }
}

/** cron_run_markers is not in the generated types; a narrow untyped handle, bound (LIVE-053). */
function markers(): MarkerClient['from'] {
  const client = createAdminClient() as unknown as MarkerClient
  return client.from.bind(client)
}

interface Counts {
  candidates: number
  sent: number
  skipped: number
  optOut: number
  deduped: number
  failed: number
}

export async function sendMemberComebacks(opts: { now?: Date; limit?: number } = {}): Promise<Counts> {
  const now = opts.now ?? new Date()
  const counts: Counts = { candidates: 0, sent: 0, skipped: 0, optOut: 0, deduped: 0, failed: 0 }
  const admin = createAdminClient()

  const since = new Date(now.getTime() - 7 * 86_400_000).toISOString()
  const { data: rows, error } = await admin
    .from('profiles')
    .select('id, display_name, auth_user_id, nexus_region_id, created_at')
    .gte('created_at', since)
    .not('nexus_region_id', 'is', null)
    .not('auth_user_id', 'is', null)
    .is('suspended_at', null)
    .or('is_system.is.null,is_system.eq.false')
    .order('created_at', { ascending: true })
    .limit(opts.limit ?? 300)
  if (error) throw new Error(`member come-back read failed: ${error.message}`)
  const members = (rows ?? []) as { id: string; display_name: string | null; auth_user_id: string; nexus_region_id: string; created_at: string }[]
  counts.candidates = members.length
  if (members.length === 0) return counts

  const ids = members.map((m) => m.id)
  const keys = ids.flatMap((id) => [memberComebackKey(id, 'd1'), memberComebackKey(id, 'd3')])
  const [goingR, claimedR] = await Promise.all([
    admin.from('event_rsvps').select('profile_id').in('profile_id', ids).in('status', ['going', 'waitlist']),
    markers()('cron_run_markers').select('key').in('key', keys),
  ])
  if (goingR.error) throw new Error(`member come-back RSVP read failed: ${goingR.error.message}`)
  if (claimedR.error) throw new Error(`member come-back claim read failed: ${claimedR.error.message}`)
  const going = new Set(((goingR.data ?? []) as { profile_id: string }[]).map((r) => r.profile_id))
  const claimed = new Set((claimedR.data ?? []).map((r) => r.key))

  const due = members
    .map((m) => {
      const sent = new Set<MemberComebackStep>((['d1', 'd3'] as const).filter((s) => claimed.has(memberComebackKey(m.id, s))))
      return { m, step: memberComebackDue({ joinedAt: m.created_at, now, sent, hasGoing: going.has(m.id) }) }
    })
    .filter((d): d is { m: (typeof members)[number]; step: MemberComebackStep } => d.step != null)
  if (due.length === 0) return counts

  const [regions, eventRows] = await Promise.all([listRegions(), listUpcomingPublicEventsByRegion(now)])
  const bundles = new Map(groupEventsByRegion(regions, eventRows, { now, baseUrl: BASE_URL }).map((b) => [b.region.id, b]))

  for (const { m, step } of due) {
    try {
      const bundle = bundles.get(m.nexus_region_id)
      if (!bundle || bundle.events.length === 0) {
        counts.skipped++
        continue
      }
      const email = await recipientEmail(m.auth_user_id)
      if (!email) {
        counts.skipped++
        continue
      }
      if (!(await resolveSendGate(m.id, 'email', 'lifecycle', { email })).allowed) {
        counts.optOut++
        continue
      }
      const key = memberComebackKey(m.id, step)
      const reservation = await reserveLifecycleSend(admin, { recipient: email, profileId: m.id, kind: MEMBER_COMEBACK_KIND, dedupeKey: key })
      if (reservation === 'duplicate') {
        counts.deduped++
        continue
      }
      if (reservation !== 'reserved') {
        counts.skipped++
        continue
      }
      const { error: claimError } = await markers()('cron_run_markers').insert({ key })
      if (claimError) {
        await releaseLifecycleSend(admin, key)
        if (claimError.code === UNIQUE_VIOLATION) {
          counts.deduped++
          continue
        }
        throw new Error(`claim failed: ${claimError.message}`)
      }
      const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: BASE_URL, profileId: m.id, category: 'lifecycle' })
      const r = renderMemberComeback({ step, displayName: m.display_name, events: bundle.events, baseUrl: BASE_URL, unsubscribeUrl })
      try {
        await enqueueEmail(
          {
            to: email,
            subject: r.subject,
            headers: listUnsubscribeHeaders(unsubscribeUrl),
            html: emailShell(r.bodyHtml, undefined, { preheader: r.preheader }),
            text: r.text,
          },
          { lane: 'bulk', dedupeKey: key },
        )
      } catch (err) {
        await releaseLifecycleSend(admin, key)
        await markers()('cron_run_markers').delete().eq('key', key)
        throw err
      }
      counts.sent++
    } catch (err) {
      counts.failed++
      log.error('cron.member_comeback.member_failed', { profile_id: m.id, step, error: briefError(err) })
    }
  }
  return counts
}
