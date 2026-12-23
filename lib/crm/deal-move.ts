import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/database.types'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { markDealWon } from '@/lib/crm/deal-won'
import type { StageKind } from '@/lib/crm/pipeline-core'

// MOVING A DEAL. The one write behind every board and deal page: a Space's own (moveSpaceDeal in
// lib/crm/stages.ts) and the Console's (moveDeal in app/(main)/admin/crm/actions.ts). The stage the
// person was looking at must still be the deal's stage, so an old page never undoes a teammate's move.
//
// authz-delegated: this module opens no client of its own. Callers gate first, check that the target stage
// is one they may use, and hand in the client they write with.

/** Said when the deal is no longer where the page showed it. */
export const DEAL_MOVED = 'Someone moved this deal while you had it open. Refresh to see where it is now, then try again.'
const MOVE_FAILED = 'Could not move the deal. Try again.'

export async function moveDealFromStage(db: SupabaseClient<Database>, input: {
  dealId: string
  stageId: string
  kind: StageKind
  by: string | null
  /** Bind the read and the write to one Space, so a deal from another Space moves nothing. */
  spaceId?: string
  /** The stage on screen. Null means the page showed no stage. Undefined skips the check. */
  fromStageId: string | null | undefined
}): Promise<ActionResult> {
  const { dealId, stageId, kind, by, spaceId, fromStageId } = input

  let read = db.from('crm_deals').select('id, stage_id').eq('id', dealId)
  if (spaceId) read = read.eq('space_id', spaceId)
  const { data: deal, error: readError } = await read.maybeSingle()
  if (readError) return fail(MOVE_FAILED)
  if (!deal) return fail('That deal is not part of this pipeline.')
  if (fromStageId !== undefined && deal.stage_id !== fromStageId) return fail(DEAL_MOVED)

  // Won goes through the one place a deal is won (SCAN-1387), the same path a payment takes. False means
  // it was already won, or it moved since the read, and the write below tells those two apart.
  if (kind === 'won' && (await markDealWon(dealId, { stageId, by, ...(fromStageId !== undefined ? { fromStageId } : {}) }))) return ok()

  const now = new Date().toISOString()
  let write = db
    .from('crm_deals')
    .update({ stage_id: stageId, status: kind, closed_at: kind === 'open' ? null : now, updated_at: now })
    .eq('id', dealId)
  if (spaceId) write = write.eq('space_id', spaceId)
  // The check above can be overtaken. The write itself decides which of two moves wins.
  if (fromStageId !== undefined) write = fromStageId === null ? write.is('stage_id', null) : write.eq('stage_id', fromStageId)
  const { data: moved, error } = await write.select('id')
  if (error) return fail(MOVE_FAILED)
  if (fromStageId !== undefined && !moved?.length) return fail(DEAL_MOVED)
  return ok()
}
