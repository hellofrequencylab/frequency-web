import 'server-only'

// ASK ME FIRST (EMAIL-132, Autopilot phase 1). A Space sequence can be set to wait for the owner's OK before
// each email goes out (space_drip_sequences.approval_mode = 'ask'). The drip runner asks approvalGate before a
// send: a step nobody has answered is HELD (context.approval_hold), the owner sees it in the automation console
// and says Send or Skip, and an answer nobody gives within 48 hours lets that one email pass by (the sequence
// moves on, nothing is sent). Sending itself is untouched: an approved step still goes through every gate.
//
// authz-delegated: the list and both answers take a Space id the caller's action already gated
// (requireAutomationEditor in lib/spaces/automation.ts) and bind every read and write to that space_id.

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'

/** How long an unanswered email waits before it passes by. */
export const APPROVAL_WAIT_MS = 48 * 3_600_000
/** How often the runner looks at a held email again (so an answer is picked up within the hour). */
export const APPROVAL_RECHECK_MS = 3_600_000

export type ApprovalMode = 'auto' | 'ask'

/** A stored approval mode, or 'auto' (the default for every sequence). Pure. */
export function normalizeApprovalMode(raw: unknown): ApprovalMode {
  return raw === 'ask' ? 'ask' : 'auto'
}

/** What the runner does with one due step. Pure. */
export type ApprovalGate =
  | { kind: 'send' }
  | { kind: 'skip' }
  | { kind: 'expire' }
  | { kind: 'hold'; since: string; fresh: boolean }

const asCtx = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/**
 * The gate for one due step. 'auto' always sends. Under 'ask': an approved step sends, a skipped step passes
 * by, a step already held for 48 hours expires, and anything else is held (fresh = this is the first time).
 * Pure.
 */
export function approvalGate(mode: ApprovalMode, context: unknown, stepOrder: number, nowMs: number): ApprovalGate {
  if (mode !== 'ask') return { kind: 'send' }
  const ctx = asCtx(context)
  if (ctx.approved_step === stepOrder) return { kind: 'send' }
  if (ctx.skipped_step === stepOrder) return { kind: 'skip' }
  const hold = asCtx(ctx.approval_hold)
  if (hold.step === stepOrder && typeof hold.at === 'string') {
    const at = Date.parse(hold.at)
    if (Number.isFinite(at) && nowMs - at >= APPROVAL_WAIT_MS) return { kind: 'expire' }
    return { kind: 'hold', since: hold.at, fresh: false }
  }
  return { kind: 'hold', since: new Date(nowMs).toISOString(), fresh: true }
}

/** The context with a hold recorded for this step. Pure. */
export function withApprovalHold(context: unknown, stepOrder: number, since: string): Record<string, unknown> {
  return { ...asCtx(context), approval_hold: { step: stepOrder, at: since } }
}

/** The context once a step is done with (sent, skipped or expired): no hold, no answer left behind. Pure. */
export function withoutApproval(context: unknown): Record<string, unknown> {
  const rest = { ...asCtx(context) }
  delete rest.approval_hold
  delete rest.approved_step
  delete rest.skipped_step
  return rest
}

// ── The console: emails waiting for the owner's OK ────────────────────────────────────────────────

/** One email waiting for a yes, as the console shows it. */
export interface AwaitingApprovalEmail {
  enrollmentId: string
  email: string
  name: string | null
  sequenceId: string
  sequenceName: string
  stepOrder: number
  subject: string
  waitingSince: string
}

type Row = Record<string, unknown>
type Loose = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => {
        eq: (k: string, v: string) => Promise<{ data: Row[] | null; error: unknown }> & {
          maybeSingle: () => Promise<{ data: Row | null; error: unknown }>
        }
        in: (k: string, v: string[]) => Promise<{ data: Row[] | null; error: unknown }>
        not: (k: string, op: string, v: null) => { eq: (k: string, v: string) => Promise<{ data: Row[] | null; error: unknown }> }
      }
    }
    update: (p: Row) => {
      eq: (k: string, v: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => Promise<{ error: unknown }> } }
    }
  }
}
const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** The emails a Space's ask-first sequences are holding for the owner, oldest first. FAIL-SAFE to []. */
export async function listAwaitingApproval(spaceId: string): Promise<AwaitingApprovalEmail[]> {
  try {
    const { data: rows, error } = await db()
      .from('space_drip_enrollments')
      .select('id, email, contact_id, sequence_id, current_step, context')
      .eq('space_id', spaceId)
      .not('context->approval_hold', 'is', null)
      .eq('status', 'enrolled')
    if (error || !rows?.length) return []
    const seqIds = [...new Set(rows.map((r) => String(r.sequence_id)))]
    const contactIds = [...new Set(rows.map((r) => String(r.contact_id)))]
    const [seqs, steps, contacts] = await Promise.all([
      db().from('space_drip_sequences').select('id, name').eq('space_id', spaceId).in('id', seqIds),
      db().from('space_drip_steps').select('sequence_id, step_order, subject').eq('space_id', spaceId).in('sequence_id', seqIds),
      db().from('contacts').select('id, display_name').eq('space_id', spaceId).in('id', contactIds),
    ])
    const seqName = new Map((seqs.data ?? []).map((s) => [String(s.id), String(s.name ?? '')]))
    const subjectOf = new Map((steps.data ?? []).map((s) => [`${s.sequence_id}:${s.step_order}`, String(s.subject ?? '')]))
    const nameOf = new Map((contacts.data ?? []).map((c) => [String(c.id), str(c.display_name)]))
    const out: AwaitingApprovalEmail[] = []
    for (const r of rows) {
      const hold = asCtx(asCtx(r.context).approval_hold)
      if (typeof hold.step !== 'number' || typeof hold.at !== 'string') continue
      out.push({
        enrollmentId: String(r.id),
        email: String(r.email ?? ''),
        name: nameOf.get(String(r.contact_id)) ?? null,
        sequenceId: String(r.sequence_id),
        sequenceName: seqName.get(String(r.sequence_id)) ?? 'Sequence',
        stepOrder: hold.step,
        subject: subjectOf.get(`${r.sequence_id}:${hold.step}`) ?? '',
        waitingSince: hold.at,
      })
    }
    return out.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince))
  } catch (err) {
    log.error('spaces.drip.approval_list_failed', { spaceId, error: briefError(err) })
    return []
  }
}

/** Answer one held email: 'send' lets it go out on the runner's next look, 'skip' lets it pass by. The answer
 *  is pinned to the step that was held, so it can never approve a later email. */
export async function answerDripApproval(
  spaceId: string,
  enrollmentId: string,
  answer: 'send' | 'skip',
): Promise<{ ok: true } | { error: string }> {
  if (!spaceId || !enrollmentId) return { error: 'That email is no longer waiting.' }
  try {
    const { data: row } = await db()
      .from('space_drip_enrollments')
      .select('id, status, context')
      .eq('id', enrollmentId)
      .eq('space_id', spaceId)
      .maybeSingle()
    const hold = asCtx(asCtx(row?.context).approval_hold)
    if (!row || row.status !== 'enrolled' || typeof hold.step !== 'number') return { error: 'That email is no longer waiting.' }
    const rest = { ...asCtx(row.context) }
    delete rest.approval_hold
    // EMAIL-140: `answered` outlives the step (withoutApproval keeps it), so the Autopilot page can say how often the
    // owner said yes before offering Send on its own.
    const context =
      answer === 'send'
        ? { ...rest, approved_step: hold.step, answered: 'yes' }
        : { ...rest, skipped_step: hold.step, answered: 'skip' }
    const { error } = await db()
      .from('space_drip_enrollments')
      .update({ context, next_run_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', enrollmentId)
      .eq('space_id', spaceId)
      .eq('status', 'enrolled')
    if (error) return { error: 'Could not save that. Try again.' }
    return { ok: true }
  } catch (err) {
    log.error('spaces.drip.approval_answer_failed', { spaceId, enrollmentId, error: briefError(err) })
    return { error: 'Could not save that. Try again.' }
  }
}
