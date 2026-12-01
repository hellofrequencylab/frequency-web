/**
 * The finale notice (FH-031V). Owner ruling 2026-11-30: finishers are told, in app and by email, once,
 * when they finish. The finish writer (lib/hunts/run-finish.ts) queues it in the Hunt outbox in the same
 * pass that marks the run completed; only the caller that wrote the finish queues, so a run is told once.
 *
 * Two rows, one per channel, each keyed so the outbox collapses a retry: the outbox is unique on
 * (consumer, event_id) and its receipt on (consumer, semantic_key). Both rows sit under the finale
 * aggregate (`finaleBroadcastAggregate`), which route health already counts. The payload carries ids
 * only, never a name or an address: the sender reads those when it sends.
 *
 * Nothing here sends. The in-app and email senders (lib/hunts/finale-send.ts, run by app/api/cron/hunt-outbox)
 * drain these rows; the owner approved their words on 2026-11-30.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { semanticKey } from './outbox'
import { finaleBroadcastAggregate, parseFinale } from './rally-finale'

export const FINALE_NOTICE_CONSUMERS = ['finale_inapp', 'finale_email'] as const
export type FinaleNoticeConsumer = (typeof FINALE_NOTICE_CONSUMERS)[number]
const FINALE_NOTICE_EVENT_TYPE = 'hunt.finale.finished'

type FinishedRun = { huntId: string; runId: string; versionId: string; profileId: string | null }

/** The outbox rows for one finished run of a Trail that ends at `eventId`. Pure. */
function finaleNoticeRows(run: FinishedRun, eventId: string) {
  const aggregate = finaleBroadcastAggregate(eventId)
  return FINALE_NOTICE_CONSUMERS.map((consumer) => ({
    hunt_id: run.huntId,
    consumer,
    event_id: `finale-finished:${run.runId}`,
    event_type: FINALE_NOTICE_EVENT_TYPE,
    aggregate_kind: aggregate.kind,
    aggregate_id: aggregate.id,
    semantic_key: semanticKey({ consumer, huntId: run.huntId, subject: run.runId, effect: 'finale_notice' }),
    payload: { run_id: run.runId, version_id: run.versionId, event_id: eventId, profile_id: run.profileId },
  }))
}

/**
 * Queue the finale notice for a run that just finished, when its edition names a finale. Answers what
 * it did; a failed read or write throws, and the finish writer logs it without undoing the finish.
 */
export async function queueFinaleNotice(client: SupabaseClient, run: FinishedRun): Promise<'no_finale' | 'queued'> {
  const { data, error } = await client.from('hunt_versions').select('policy').eq('id', run.versionId).eq('hunt_id', run.huntId).maybeSingle()
  if (error) throw new Error(error.message)
  const finale = parseFinale((data as { policy?: unknown } | null)?.policy)
  if (!finale) return 'no_finale'
  const { error: queueError } = await client.from('hunt_outbox')
    .upsert(finaleNoticeRows(run, finale.eventId), { onConflict: 'consumer,event_id', ignoreDuplicates: true })
  if (queueError) throw new Error(queueError.message)
  return 'queued'
}
