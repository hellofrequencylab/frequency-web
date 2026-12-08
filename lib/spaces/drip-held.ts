import 'server-only'

// EMAILS THE EMAIL CHECK HELD, AND THEIR FIX (LIVE-3052). The drip runner's personal path refuses to send a step the
// email check blocks (lib/spaces/drip-runner.ts holdForCheck) and records why on the enrollment's context under
// check_hold. The Space automation console lists those here, each as the person will read it, with an edit box:
//   - fixHeldDripEmail saves the person's own copy of that step on that enrollment (never the step itself, so one
//     person's fix changes nobody else's email), clears the hold and makes the step due. It is refused while the
//     fixed copy still fails the check, so nothing flagged can be sent from here either.
//   - skipHeldDripEmail stops that one person's sequence instead.
//
// authz-delegated: every function takes a Space id the caller's action already gated (requireAutomationEditor in
// lib/spaces/automation.ts) and binds every read and write to that space_id.

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'
import { CREATOR_CALL_SPACE_SLUG, CREATOR_CALL_URL } from '@/lib/events/creator-call'
import { dripMergeValues } from '@/lib/spaces/drip-merge'
import { checkDripDraft, dripEditKeys, dripStepDraft, dripStepTemplate } from '@/lib/spaces/drip-check'

/** One held email, as the console shows it. */
export interface HeldDripEmail {
  enrollmentId: string
  email: string
  /** The sequence it belongs to (space_drip_sequences.id). */
  sequenceId: string
  sequenceName: string
  stepOrder: number
  /** Why the runner held it, as it said at the time. */
  reasons: string[]
  heldAt: string | null
  /** The email as it would read now, links still {{claim_link}} / {{call_link}}. */
  draft: { subject: string; body: string }
  fullName: string | null
  frequencyVoice: boolean
}

type Row = Record<string, unknown>
type Loose = {
  from: (t: string) => {
    select: (c: string) => {
      eq: (k: string, v: string) => {
        eq: (k: string, v: string) => Promise<{ data: Row[] | null }> & { maybeSingle: () => Promise<{ data: Row | null }> }
        maybeSingle: () => Promise<{ data: Row | null }>
      } & Promise<{ data: Row[] | null }>
    }
    update: (p: Row) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => { eq: (k: string, v: string) => Promise<{ error: unknown }> } } }
  }
}
const db = () => createAdminClient() as unknown as Loose
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const asCtx = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

async function frequencyVoice(spaceId: string): Promise<boolean> {
  const { data } = await db().from('spaces').select('slug').eq('id', spaceId).maybeSingle()
  return !data || data.slug === CREATOR_CALL_SPACE_SLUG
}

/** The held emails of a Space, oldest hold first. FAIL-SAFE to []. */
export async function listHeldDripEmails(spaceId: string): Promise<HeldDripEmail[]> {
  try {
    const { data } = await db().from('space_drip_enrollments').select('id, sequence_id, email, status, current_step, personal_line, context, contact_id').eq('space_id', spaceId).eq('status', 'enrolled')
    const held = (data ?? []).filter((r) => asCtx(r.context).check_hold)
    if (held.length === 0) return []
    const [{ data: seqs }, { data: steps }, { data: contacts }, voice] = await Promise.all([
      db().from('space_drip_sequences').select('id, name').eq('space_id', spaceId),
      db().from('space_drip_steps').select('sequence_id, step_order, subject, body').eq('space_id', spaceId),
      db().from('contacts').select('id, display_name').eq('space_id', spaceId),
      frequencyVoice(spaceId),
    ])
    const seqName = new Map((seqs ?? []).map((s) => [String(s.id), String(s.name ?? '')]))
    const names = new Map((contacts ?? []).map((c) => [String(c.id), str(c.display_name)]))
    return held
      .map((r) => {
        const ctx = asCtx(r.context)
        const hold = asCtx(ctx.check_hold)
        const stepOrder = Number(hold.step) || Number(r.current_step) || 1
        const step = (steps ?? []).find((s) => String(s.sequence_id) === String(r.sequence_id) && Number(s.step_order) === stepOrder)
        const contactName = names.get(String(r.contact_id)) ?? null
        const values = dripMergeValues({ contactName, personalLine: str(r.personal_line), context: ctx, callLink: CREATOR_CALL_URL })
        const template = dripStepTemplate({ step_order: stepOrder, subject: String(step?.subject ?? ''), body: String(step?.body ?? '') }, ctx)
        return {
          enrollmentId: String(r.id),
          email: String(r.email ?? ''),
          sequenceId: String(r.sequence_id),
          sequenceName: seqName.get(String(r.sequence_id)) ?? 'Sequence',
          stepOrder,
          reasons: Array.isArray(hold.reasons) ? hold.reasons.map(String).slice(0, 12) : [],
          heldAt: str(hold.at),
          draft: dripStepDraft(template, values),
          fullName: str(ctx.name) ?? contactName,
          frequencyVoice: voice,
        }
      })
      .sort((a, b) => (a.heldAt ?? '').localeCompare(b.heldAt ?? ''))
  } catch (err) {
    log.error('spaces.drip_held.list_failed', { spaceId, error: briefError(err) })
    return []
  }
}

/** Save one person's fixed copy of the held step, clear the hold and make it due. Refused while it still fails. */
export async function fixHeldDripEmail(
  spaceId: string,
  enrollmentId: string,
  edit: { subject: string; body: string },
): Promise<{ ok: true } | { error: string }> {
  const subject = String(edit?.subject ?? '').trim().slice(0, 200)
  const body = String(edit?.body ?? '').trim().slice(0, 5000)
  if (!subject || !body) return { error: 'Write a subject and an email.' }
  const { data: row } = await db().from('space_drip_enrollments').select('id, email, status, current_step, context').eq('id', enrollmentId).eq('space_id', spaceId).maybeSingle()
  if (!row || row.status !== 'enrolled') return { error: 'That email is no longer waiting.' }
  const ctx = asCtx(row.context)
  const check = checkDripDraft({ subject, body }, { to: str(row.email), fullName: str(ctx.name), orgName: str(ctx.name), frequencyVoice: await frequencyVoice(spaceId) })
  if (check.blocks.length > 0) return { error: `It still needs a fix: ${check.blocks.map((b) => b.detail).join(' ')}` }
  const stepOrder = Number(asCtx(ctx.check_hold).step) || Number(row.current_step) || 1
  const keys = dripEditKeys(stepOrder)
  const next: Record<string, unknown> = { ...ctx, [keys.subject]: subject, [keys.body]: body }
  delete next.check_hold
  const { error } = await db()
    .from('space_drip_enrollments')
    .update({ context: next, next_run_at: new Date().toISOString() })
    .eq('id', enrollmentId)
    .eq('space_id', spaceId)
    .eq('status', 'enrolled')
  return error ? { error: 'Could not save that. Try again.' } : { ok: true }
}

/** Stop this one person's sequence instead of sending the held email. */
export async function skipHeldDripEmail(spaceId: string, enrollmentId: string): Promise<{ ok: true } | { error: string }> {
  const { error } = await db()
    .from('space_drip_enrollments')
    .update({ status: 'stopped', stop_reason: 'email_check' })
    .eq('id', enrollmentId)
    .eq('space_id', spaceId)
    .eq('status', 'enrolled')
  return error ? { error: 'Could not stop that one. Try again.' } : { ok: true }
}
