import 'server-only'
// THE QUICK BUILDER REMINDER RUNNER (SCAN-1368). Runs inside /api/cron/create-space-draft-reminders, after the Create a
// Space drafts, behind the same switch: read the quick builder drafts saved in the last five days, ask the Create a
// Space rule (lib/create-space/draft-recovery.ts: 1h, 1d, 3d after the save, 8am to 8pm in the browser's zone, at most
// three) which note each is owed, and send it. Mirrors lib/create-space/draft-recovery-io.ts, smaller: one open row per
// address and builder already (the unique index in 20270346590000), so there is no grouping.
//
// CHECK, THEN CLAIM, THEN SEND (ADR-1212). Before a due note the address is looked up through its CRM contact: a person
// with an account is asked through the lifecycle send gate (their own switch, consent and suppression in one), and an
// address with no account is asked of the hard suppression list alone. A transient read error holds the draft for the
// next run. Then the cross-email cap (reserveLifecycleSend, kind feature_draft), then the claim row, unique per
// (draft, kind), so two overlapping runs cannot both send. A "no" is claimed as skipped so it is never asked again.
//
// THE PURGE: every run deletes the drafts past purge_after (30 days from the save), log rows with them.

import { enqueueEmail, listUnsubscribeHeaders } from '@/lib/email'
import { isSuppressed } from '@/lib/suppression'
import { resolveSendGate } from '@/lib/comms/send-gate'
import { reserveLifecycleSend, releaseLifecycleSend } from '@/lib/lifecycle/cap-io'
import { log } from '@/lib/log'
import { createAdminClient } from '@/lib/supabase/admin'
import { draftReminderDue, isDraftReminderKind, type DraftReminderSent } from '@/lib/create-space/draft-recovery'
import { feature as featureEntry, finishHref, isFeatureId } from './catalog'
import { cleanDraft } from './draft'
import { featureDraftLink } from './draft-io'
import { buildFeatureReminderEmail } from './draft-reminder-email'

const HOUR_MS = 3_600_000
const LOOKBACK_MS = 5 * 24 * HOUR_MS
const UNIQUE_VIOLATION = '23505'

interface FeatureReminderRunResult {
  scanned: number
  sent: number
  skipped: number
  lost: number
  failed: number
  remaining: number
  purged: number
  held: Record<string, number>
}

interface FeatureReminderRunOptions {
  limit: number
  exhausted?: () => boolean
  now?: () => Date
  baseUrl?: string
}

export async function runFeatureDraftReminders(opts: FeatureReminderRunOptions): Promise<FeatureReminderRunResult> {
  const now = opts.now ?? (() => new Date())
  const exhausted = opts.exhausted ?? (() => false)
  const baseUrl = (opts.baseUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com').replace(/\/+$/, '')
  const admin = createAdminClient()
  const t0 = now().getTime()
  const result: FeatureReminderRunResult = { scanned: 0, sent: 0, skipped: 0, lost: 0, failed: 0, remaining: 0, purged: 0, held: {} }

  const { count: purged, error: purgeError } = await admin.from('feature_drafts').delete({ count: 'exact' }).lt('purge_after', new Date(t0).toISOString())
  if (purgeError) log.error('cron.feature_draft_reminders.purge_failed', { error: purgeError.message })
  else result.purged = purged ?? 0
  if (opts.limit <= 0) return result

  const { data, error } = await admin
    .from('feature_drafts')
    .select('id, feature, email, draft, tz, saved_at, finished_at, unsubscribed_at')
    .gte('saved_at', new Date(t0 - LOOKBACK_MS).toISOString())
    .is('finished_at', null)
    .is('unsubscribed_at', null)
    .order('saved_at', { ascending: true })
    .limit(opts.limit)
  if (error) throw new Error(`[feature-draft-reminders] read failed: ${error.message}`)
  const rows = data ?? []
  result.scanned = rows.length
  if (rows.length === 0) return result

  const { data: logRows, error: logError } = await admin.from('feature_draft_email_log').select('draft_id, trigger_kind, sent_at').in('draft_id', rows.map((r) => r.id))
  if (logError) throw new Error(`[feature-draft-reminders] log read failed: ${logError.message}`)
  const sentBy = new Map<string, DraftReminderSent[]>()
  for (const r of logRows ?? []) {
    if (!isDraftReminderKind(r.trigger_kind)) continue
    const list = sentBy.get(r.draft_id) ?? []
    list.push({ kind: r.trigger_kind, sentAt: r.sent_at })
    sentBy.set(r.draft_id, list)
  }
  const hold = (why: string) => {
    result.held[why] = (result.held[why] ?? 0) + 1
  }

  for (const [i, row] of rows.entries()) {
    if (exhausted()) {
      result.remaining = rows.length - i
      break
    }
    try {
      if (!isFeatureId(row.feature)) {
        hold('unknown_feature')
        continue
      }
      const decision = draftReminderDue(now(), { savedAt: row.saved_at, convertedAt: row.finished_at, unsubscribedAt: row.unsubscribed_at, handleTaken: false }, sentBy.get(row.id) ?? [], row.tz)
      if (decision.kind === null) {
        hold(decision.why)
        continue
      }
      const kind = decision.kind
      const address = row.email.trim().toLowerCase()
      const verdict = await personVerdict(admin, address)
      if (verdict === 'error') {
        hold('person_error')
        continue
      }
      const skipReason = verdict.skip
      const dedupeKey = `feature_draft:${row.id}:${kind}`
      let alreadySent = false
      if (!skipReason) {
        const reservation = await reserveLifecycleSend(admin, { recipient: address, profileId: verdict.profileId, kind: 'feature_draft', dedupeKey })
        if (reservation === 'capped' || reservation === 'error') {
          hold(reservation === 'capped' ? 'capped' : 'cap_error')
          continue
        }
        alreadySent = reservation === 'duplicate'
      }
      const { error: claimError } = await admin.from('feature_draft_email_log').insert({ draft_id: row.id, trigger_kind: kind, message_ref: skipReason })
      if (claimError) {
        if (claimError.code === UNIQUE_VIOLATION) result.lost++
        else {
          result.failed++
          log.error('cron.feature_draft_reminders.claim_failed', { draft_id: row.id, kind, error: claimError.message })
          if (!skipReason && !alreadySent) await releaseLifecycleSend(admin, dedupeKey)
        }
        continue
      }
      if (skipReason) {
        result.skipped++
        continue
      }
      if (alreadySent) {
        result.lost++
        continue
      }
      const entry = featureEntry(row.feature)
      const draft = cleanDraft(row.feature, row.draft)
      const link = featureDraftLink(row.id)
      const unsubscribeUrl = `${baseUrl}/unsubscribe?d=${link}`
      const payload = buildFeatureReminderEmail({
        kind,
        to: address,
        feature: row.feature,
        made: entry.made,
        name: (draft.name || draft.from || '').trim() || null,
        finishUrl: `${baseUrl}${finishHref(row.feature)}`,
        unsubscribeUrl,
      })
      try {
        await enqueueEmail({ ...payload, headers: listUnsubscribeHeaders(unsubscribeUrl) }, { dedupeKey })
      } catch (e) {
        await releaseLifecycleSend(admin, dedupeKey)
        throw e
      }
      result.sent++
    } catch (e) {
      result.failed++
      log.error('cron.feature_draft_reminders.failed', { draft_id: row.id, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return result
}

/** May this address get a quick builder reminder? skip null means yes; 'skipped:*' means no (claimed, never asked
 *  again); 'error' holds it for the next run. */
async function personVerdict(
  admin: ReturnType<typeof createAdminClient>,
  address: string,
): Promise<{ skip: string | null; profileId: string | null } | 'error'> {
  const { data, error } = await admin.from('contacts').select('profile_id').eq('email', address).not('profile_id', 'is', null).limit(1)
  if (error) {
    log.error('cron.feature_draft_reminders.person_read_failed', { error: error.message })
    return 'error'
  }
  const profileId = (data ?? [])[0]?.profile_id ?? null
  if (!profileId) return { skip: (await isSuppressed(address)) ? 'skipped:suppressed' : null, profileId: null }
  const gate = await resolveSendGate(profileId, 'email', 'lifecycle', { email: address })
  if (gate.allowed) return { skip: null, profileId }
  return gate.reason === 'error' ? 'error' : { skip: `skipped:${gate.reason}`, profileId }
}
