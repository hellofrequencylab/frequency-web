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
/** How long an answer can be taken back (EMAIL-142, screen S4): the runner does not look again before then. The
 *  screen counts 10 seconds; the extra 5 cover the round trip, so an Undo tapped at the last second still lands. */
export const APPROVAL_UNDO_MS = 15_000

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

/** The context once an unanswered step is let go (EMAIL-143): done with, plus a note of what was let go and
 *  when, which the Automation page reads to say "N emails were let go while you were away". Pure. */
export function withLetGo(context: unknown, stepOrder: number, at: string): Record<string, unknown> {
  return { ...withoutApproval(context), let_go: { step: stepOrder, at } }
}

/** How many emails were let go since `sinceMs`, from enrollment contexts. Pure. */
export function countLetGo(contexts: readonly unknown[], sinceMs: number): number {
  let n = 0
  for (const c of contexts) {
    const lg = asCtx(asCtx(c).let_go)
    const at = typeof lg.at === 'string' ? Date.parse(lg.at) : NaN
    if (Number.isFinite(at) && at >= sinceMs) n++
  }
  return n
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
      eq: (k: string, v: string) => {
        eq: (k: string, v: string) => {
          eq: (k: string, v: string) => Promise<{ error: unknown }> & {
            select: (c: string) => Promise<{ data: Row[] | null; error: unknown }>
          }
        }
      }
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
    // EMAIL-142: the answer keeps when the email was first held (held_at), so Undo can put it back exactly, and the
    // runner does not look again for APPROVAL_UNDO_MS, so Undo always lands before anything goes out.
    const held = typeof hold.at === 'string' ? { held_at: hold.at } : {}
    const context =
      answer === 'send'
        ? { ...rest, ...held, approved_step: hold.step, answered: 'yes' }
        : { ...rest, ...held, skipped_step: hold.step, answered: 'skip' }
    const { error } = await db()
      .from('space_drip_enrollments')
      .update({
        context,
        next_run_at: new Date(Date.now() + APPROVAL_UNDO_MS).toISOString(),
        updated_at: new Date().toISOString(),
      })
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

/** The context with an answer taken back: held again from when it was first held, no answer left. Null when there
 *  is no answer to take back. Pure. */
export function withAnswerUndone(context: unknown, nowMs: number): Record<string, unknown> | null {
  const ctx = asCtx(context)
  const step = typeof ctx.approved_step === 'number' ? ctx.approved_step : typeof ctx.skipped_step === 'number' ? ctx.skipped_step : null
  if (step === null) return null
  const rest = { ...ctx }
  const at = typeof rest.held_at === 'string' ? rest.held_at : new Date(nowMs).toISOString()
  delete rest.approved_step
  delete rest.skipped_step
  delete rest.answered
  delete rest.held_at
  return { ...rest, approval_hold: { step, at } }
}

/** Take back a Send or a Skip (EMAIL-142). Works while the runner has not picked the email up yet, which the
 *  answer guarantees for APPROVAL_UNDO_MS; after that it says the email already moved on. */
export async function undoDripApproval(spaceId: string, enrollmentId: string): Promise<{ ok: true } | { error: string }> {
  const tooLate = { error: 'Too late to undo. That email already moved on.' }
  if (!spaceId || !enrollmentId) return tooLate
  try {
    const { data: row } = await db()
      .from('space_drip_enrollments')
      .select('id, status, context')
      .eq('id', enrollmentId)
      .eq('space_id', spaceId)
      .maybeSingle()
    const context = row && row.status === 'enrolled' ? withAnswerUndone(row.context, Date.now()) : null
    if (!context) return tooLate
    const { data, error } = await db()
      .from('space_drip_enrollments')
      .update({ context, next_run_at: new Date(Date.now() + APPROVAL_RECHECK_MS).toISOString(), updated_at: new Date().toISOString() })
      .eq('id', enrollmentId)
      .eq('space_id', spaceId)
      .eq('status', 'enrolled')
      .select('id')
    if (error) return { error: 'Could not undo that. Try again.' }
    return Array.isArray(data) && data.length > 0 ? { ok: true } : tooLate
  } catch (err) {
    log.error('spaces.drip.approval_undo_failed', { spaceId, enrollmentId, error: briefError(err) })
    return { error: 'Could not undo that. Try again.' }
  }
}

/** How many of this Space's emails were let go unanswered in the last 7 days (EMAIL-143). 0 on any error. */
export async function recentLetGo(spaceId: string): Promise<number> {
  if (!spaceId) return 0
  try {
    const { data } = await db()
      .from('space_drip_enrollments')
      .select('context')
      .eq('space_id', spaceId)
      .not('context->let_go', 'is', null)
      .eq('space_id', spaceId)
    return countLetGo((data ?? []).map((r) => r.context), Date.now() - 7 * 86_400_000)
  } catch {
    return 0
  }
}

/** One held email, as Look before sending draws it. `state` says whether it still waits or was let go. */
export interface WaitingOne {
  enrollmentId: string
  state: 'waiting' | 'gone'
  to: string
  sequenceId: string
  sequenceName: string
  stepOrder: number
  subject: string
  preheader: string | null
  body: string
  waitingSince: string | null
}

/** EMAIL-217 (S4b / S4c): one held or let-go email for the Email app's Look before sending. Null when the
 *  enrollment is not this Space's. FAIL-SAFE to null. */
export async function loadWaitingOne(spaceId: string, enrollmentId: string): Promise<WaitingOne | null> {
  if (!/^[0-9a-f-]{36}$/i.test(enrollmentId)) return null
  try {
    const client = db()
    const { data: en } = await client
      .from('space_drip_enrollments')
      .select('id, email, contact_id, sequence_id, current_step, context')
      .eq('space_id', spaceId)
      .eq('id', enrollmentId)
      .maybeSingle()
    if (!en) return null
    const ctx = asCtx(en.context)
    const hold = asCtx(ctx.approval_hold)
    const letGo = asCtx(ctx.let_go)
    const held = typeof hold.step === 'number'
    const step = held ? (hold.step as number) : typeof letGo.step === 'number' ? (letGo.step as number) : Number(en.current_step ?? 0)
    const [seq, stepRow, contact] = await Promise.all([
      client.from('space_drip_sequences').select('name').eq('space_id', spaceId).eq('id', String(en.sequence_id)).maybeSingle(),
      client.from('space_drip_steps').select('subject, preheader, body').eq('sequence_id', String(en.sequence_id)).eq('step_order', String(step)).maybeSingle(),
      en.contact_id ? client.from('contacts').select('display_name').eq('space_id', spaceId).eq('id', String(en.contact_id)).maybeSingle() : Promise.resolve({ data: null }),
    ])
    const name = str((contact.data as Row | null)?.display_name)
    const email = String(en.email ?? '')
    return {
      enrollmentId: String(en.id),
      state: held ? 'waiting' : 'gone',
      to: name ?? email,
      sequenceId: String(en.sequence_id),
      sequenceName: str(seq.data?.name) ?? 'Sequence',
      stepOrder: step,
      subject: String(stepRow.data?.subject ?? ''),
      preheader: str(stepRow.data?.preheader),
      body: String(stepRow.data?.body ?? ''),
      waitingSince: held && typeof hold.at === 'string' ? hold.at : null,
    }
  } catch (err) {
    log.error('spaces.email_autopilot.one_failed', { spaceId, error: briefError(err) })
    return null
  }
}
