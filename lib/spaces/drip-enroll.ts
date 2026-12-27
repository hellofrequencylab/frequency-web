// PER-SPACE DRIP ENROLLMENT + TRIGGER DISPATCH (ADR-561, the RUNNER behind the automation SURFACE).
// The surface (lib/spaces/automation.ts) let an owner DEFINE trigger -> action rules and ordered drip
// sequences; this module is what makes them DO something at runtime:
//
//   • enrollContactInSequence — the enrollment primitive. Insert one space_drip_enrollments row at the
//     sequence's first enabled step, with next_run_at = now() + that step's delay. Idempotent via the
//     unique (sequence_id, contact_id) constraint: a re-fired trigger never double-enrolls.
//   • fireSpaceTrigger — the DISPATCHER a Space CRM event calls (fire-safe). For a given (space, event,
//     contact) it finds every ENABLED rule on that trigger and runs its action: for the 'email_audience'
//     action it enrolls the contact into the rule's targeted drip sequence when one is named, else it
//     records the intent (a one-shot email action reuses the drip send path via a single-step sequence).
//
// SHAPE (mirrors lib/nurture/enroll.ts + lib/spaces/automation.ts): service-role admin client over the
// space_drip_enrollments table (not in the generated DB types yet, ADR-246), space_id-scoped on every
// read + write. Server-only. NO 'use server' directive so it can export helpers + be imported by the
// runner and the trigger sites.
//
// FIRE-SAFE BY CONTRACT (the hard rule): fireSpaceTrigger and enrollContactInSequence NEVER throw. Every
// path is wrapped in try/catch and swallows its own error (logged), so a rule misconfiguration or a DB
// blip in the automation path can never break the CRM event that fired it (a contact still graduates, a
// member still joins). The caller fires-and-forgets (`void fireSpaceTrigger(...)`).

import { createAdminClient } from '@/lib/supabase/admin'
import { log, briefError } from '@/lib/log'
import { escapeLike } from '@/lib/search-sanitize'
import { normalizeDelayHours, type SpaceAutomationTrigger } from '@/lib/spaces/automation'
import {
  autopilotStarter,
  starterMoves,
  starterRearms,
  starterRunAt,
  usualGapDays,
  type AutopilotStarter,
  type StarterMoment,
} from '@/lib/spaces/autopilot-starters'
import { eventInstant } from '@/lib/time/zone'

// ── Types ─────────────────────────────────────────────────────────────────────────────────────────

/** What one enrollment attempt reports. `enrolled` false = a no-op (already enrolled, or nothing to
 *  enroll into); never an error (the path is fail-safe). */
interface EnrollResult {
  enrolled: boolean
}

/** The untyped admin-client seam (space_drip_* tables + contacts are not in the generated types yet). */
type Row = Record<string, unknown>

// ── ENROLLMENT PRIMITIVE ────────────────────────────────────────────────────────────────────────

/** EMAIL-134: the moment an Autopilot starter is timed against, read from what the trigger carried: the
 *  event (by id; its stored start is a wall clock in its own zone, ADR-1211) or the booked time. FAIL-SAFE:
 *  an unreadable moment is an empty one, and an empty one enrolls nobody. */
async function readStarterMoment(
  context: Record<string, string> | null,
  rhythm: { spaceId: string; email: string; profileId: string | null } | null = null,
): Promise<StarterMoment> {
  const moment: StarterMoment = {}
  if (rhythm) moment.usualGapDays = usualGapDays(await readVisits(rhythm.spaceId, rhythm.email, rhythm.profileId))
  const booked = context?.booking_starts_at ? new Date(context.booking_starts_at) : null
  if (booked && !Number.isNaN(booked.getTime())) moment.bookingStartsAt = booked
  const eventId = context?.event_id?.trim()
  if (!eventId) return moment
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => { maybeSingle: () => Promise<{ data: Row | null; error: unknown }> }
        }
      }
    }
    const { data } = await db.from('events').select('starts_at, ends_at, time_zone').eq('id', eventId).maybeSingle()
    if (!data) return moment
    const zone = typeof data.time_zone === 'string' ? data.time_zone : null
    moment.eventTimeZone = zone
    moment.eventStartsAt = eventInstant(typeof data.starts_at === 'string' ? data.starts_at : null, zone)
    moment.eventEndsAt = eventInstant(typeof data.ends_at === 'string' ? data.ends_at : null, zone)
  } catch {
    // An unread event leaves the moment without a start, so the starter waits for nobody.
  }
  return moment
}

/** EMAIL-138: when this person's confirmed bookings here start, by their account or the address they booked
 *  with. FAIL-SAFE: an unreadable history is an empty one, and an empty one has no rhythm (no rebook nudge). */
async function readVisits(spaceId: string, email: string, profileId: string | null): Promise<Date[]> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: 'space_bookings') => {
        select: (c: string) => {
          eq: (c: string, v: string) => {
            eq: (c: string, v: string) => {
              or: (f: string) => { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => Promise<{ data: Row[] | null; error: unknown }> } }
            }
          }
        }
      }
    }
    // An address with a filter character is matched by account only, never spliced into the filter.
    const byEmail = /^[^\s,()"\\]+$/.test(email) ? [`guest_email.eq.${email}`] : []
    const who = [...byEmail, ...(profileId ? [`member_profile_id.eq.${profileId}`] : [])].join(',')
    if (!who) return []
    const { data, error } = await db
      .from('space_bookings')
      .select('starts_at')
      .eq('space_id', spaceId)
      .eq('status', 'confirmed')
      .or(who)
      .order('starts_at', { ascending: false })
      .limit(24)
    if (error) return []
    return (data ?? []).map((r) => new Date(String(r.starts_at)))
  } catch {
    return []
  }
}

/**
 * Enroll ONE Space contact into ONE of the Space's drip sequences. Inserts a space_drip_enrollments
 * row at the sequence's FIRST ENABLED step, with next_run_at = now() + that step's delay_hours. Both
 * the sequence AND the contact are re-read PINNED to space_id, so a cross-space sequence/contact id
 * enrolls NOTHING (tenancy holds even though the caller already scoped). Idempotent: the unique
 * (sequence_id, contact_id) index makes a repeat enroll a no-op (upsert ignoreDuplicates). FAIL-SAFE:
 * any error returns { enrolled: false } and is logged, never thrown.
 */
export async function enrollContactInSequence(
  spaceId: string,
  sequenceId: string,
  contactId: string,
  /** EMAIL-131: the moment that started it (event or service name, when), kept for merge fields. */
  context?: Record<string, string> | null,
): Promise<EnrollResult> {
  if (!spaceId || !sequenceId || !contactId) return { enrolled: false }
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            eq: (col: string, val: string) => {
              maybeSingle: () => Promise<{ data: Row | null; error: unknown }>
              order: (col: string, o: { ascending: boolean }) => Promise<{ data: Row[] | null; error: unknown }>
            }
          }
        }
        upsert: (
          rows: Row[],
          opts: { onConflict: string; ignoreDuplicates: boolean },
        ) => Promise<{ error: unknown }> & {
          select: (c: string) => Promise<{ data: Row[] | null; error: unknown }>
        }
      }
    }

    // The sequence must belong to THIS Space and be ENABLED (a disabled sequence enrolls nobody).
    const { data: seq } = await db
      .from('space_drip_sequences')
      .select('id, enabled, autopilot_kind')
      .eq('id', sequenceId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (!seq || seq.enabled === false) return { enrolled: false }

    // The contact must belong to THIS Space and have an email (the send address, denormalized at enroll).
    const { data: contact } = await db
      .from('contacts')
      .select('id, email, profile_id')
      .eq('id', contactId)
      .eq('space_id', spaceId)
      .maybeSingle()
    const email = typeof contact?.email === 'string' ? contact.email.trim().toLowerCase() : ''
    if (!contact || !email) return { enrolled: false }

    // The sequence's steps, ascending, SPACE-scoped. The FIRST enabled step is what we start on.
    const { data: stepRows } = await db
      .from('space_drip_steps')
      .select('step_order, delay_hours, enabled')
      .eq('space_id', spaceId)
      .eq('sequence_id', sequenceId)
      .order('step_order', { ascending: true })
    const first = (stepRows ?? [])
      .filter((s) => s.enabled !== false)
      .sort((a, b) => Number(a.step_order) - Number(b.step_order))[0]
    if (!first) return { enrolled: false } // no sendable step yet: nothing to enroll into.

    const stepOrder = Number(first.step_order) || 1
    const delayHours = normalizeDelayHours(first.delay_hours)
    let nextRunAt = new Date(Date.now() + delayHours * 3_600_000).toISOString()

    // EMAIL-134: an Autopilot starter is timed to the moment (the day before the event, the morning after,
    // two days after the visit), not to the yes. A moment that is unknown or already past enrolls nobody.
    const starter = autopilotStarter(seq.autopilot_kind)
    if (starter && starter.anchor.kind !== 'now') {
      // EMAIL-138: the rebook nudge follows the person's own rhythm here, read from their bookings.
      const rhythm =
        starter.anchor.kind === 'after_usual_gap'
          ? { spaceId, email, profileId: typeof contact.profile_id === 'string' ? contact.profile_id : null }
          : null
      const due = starterRunAt(starter, await readStarterMoment(context ?? null, rhythm), new Date())
      if (!due) {
        // EMAIL-138: a new visit with no rhythm to follow lets an older, still waiting nudge go.
        if (starterMoves(starter, 'enrolled')) await moveWaitingStarter(starter, spaceId, sequenceId, contactId, { nextRunAt: null })
        return { enrolled: false }
      }
      nextRunAt = due.toISOString()
    }

    // Idempotent enroll: the unique (sequence_id, contact_id) index folds a re-enroll to a no-op.
    // SCAN-707: `enrolled` is true only when a row came back, so a contact already in the sequence
    // is not counted as newly enrolled (the docstring always said so; the code said true).
    const { data: rows, error } = await db
      .from('space_drip_enrollments')
      .upsert(
        [
          {
            space_id: spaceId,
            sequence_id: sequenceId,
            contact_id: contactId,
            email,
            current_step: stepOrder,
            next_run_at: nextRunAt,
            status: 'enrolled',
            ...(context && Object.keys(context).length ? { context } : {}),
          },
        ],
        { onConflict: 'sequence_id,contact_id', ignoreDuplicates: true },
      )
      .select('contact_id')
    if (error) {
      log.error('spaces.drip.enroll_failed', { spaceId, sequenceId, contactId, error: briefError(error) })
      return { enrolled: false }
    }
    if ((rows ?? []).length > 0) return { enrolled: true }
    // EMAIL-137: an Autopilot starter that already ran for this person starts again for the new moment (the
    // next RSVP, the next visit). Only a finished run; the WHERE re-asserts 'done', so a run still waiting,
    // a stopped one, or a second pass racing this one is left alone. A fresh context drops the old answer.
    if (starter && (await moveWaitingStarter(starter, spaceId, sequenceId, contactId, { nextRunAt, context }))) return { enrolled: true }
    if (starter) return { enrolled: await rearmFinishedStarter(starter, spaceId, sequenceId, contactId, { email, stepOrder, nextRunAt, context }) }
    return { enrolled: false }
  } catch (err) {
    log.error('spaces.drip.enroll_threw', { spaceId, sequenceId, contactId, error: briefError(err) })
    return { enrolled: false }
  }
}

/** EMAIL-138: move a rebook or win-back run that is still waiting to the new visit's date. True when it moved. */
async function moveWaitingStarter(
  starter: AutopilotStarter,
  spaceId: string,
  sequenceId: string,
  contactId: string,
  /** A null date lets the waiting run go (it finishes without sending). */
  next: { nextRunAt: string | null; context?: Record<string, string> | null },
): Promise<boolean> {
  if (!starterMoves(starter, 'enrolled')) return false
  const patch = next.nextRunAt
    ? { next_run_at: next.nextRunAt, context: next.context && Object.keys(next.context).length ? next.context : {} }
    : { status: 'done' }
  type Q = { eq: (c: string, v: string) => Q; select: (c: string) => Promise<{ data: Row[] | null; error: unknown }> }
  const db = createAdminClient() as unknown as {
    from: (t: 'space_drip_enrollments') => { update: (patch: Record<string, unknown>) => Q }
  }
  // Re-asserts 'enrolled': a run mid-send, finished or stopped is not moved here.
  const { data, error } = await db
    .from('space_drip_enrollments')
    .update(patch)
    .eq('space_id', spaceId)
    .eq('sequence_id', sequenceId)
    .eq('contact_id', contactId)
    .eq('status', 'enrolled')
    .select('contact_id')
  if (error) {
    log.error('spaces.drip.move_failed', { spaceId, sequenceId, contactId, error: briefError(error) })
    return false
  }
  return (data ?? []).length > 0
}

/** EMAIL-137: start a finished Autopilot run again at its first step. True when a row moved. */
async function rearmFinishedStarter(
  starter: AutopilotStarter,
  spaceId: string,
  sequenceId: string,
  contactId: string,
  next: { email: string; stepOrder: number; nextRunAt: string; context?: Record<string, string> | null },
): Promise<boolean> {
  type Q = {
    eq: (c: string, v: string) => Q
    select: (c: string) => Promise<{ data: Row[] | null; error: unknown }>
  }
  const db = createAdminClient() as unknown as {
    from: (t: 'space_drip_enrollments') => {
      select: (c: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: Row | null }> } } } }
      update: (patch: Record<string, unknown>) => Q
    }
  }
  const { data: existing } = await db
    .from('space_drip_enrollments')
    .select('status')
    .eq('space_id', spaceId)
    .eq('sequence_id', sequenceId)
    .eq('contact_id', contactId)
    .maybeSingle()
  if (!starterRearms(starter, existing?.status)) return false
  const { data, error } = await db
    .from('space_drip_enrollments')
    .update({
      email: next.email,
      current_step: next.stepOrder,
      next_run_at: next.nextRunAt,
      status: 'enrolled',
      context: next.context && Object.keys(next.context).length ? next.context : {},
    })
    .eq('space_id', spaceId)
    .eq('sequence_id', sequenceId)
    .eq('contact_id', contactId)
    .eq('status', 'done')
    .select('contact_id')
  if (error) {
    log.error('spaces.drip.rearm_failed', { spaceId, sequenceId, contactId, error: briefError(error) })
    return false
  }
  if ((data ?? []).length > 0) log.info('spaces.drip.rearmed', { spaceId, sequenceId })
  return (data ?? []).length > 0
}

// SCAN-707: the upsert batch. 5,000 contacts is the audience resolver's ceiling; ten batches of 500
// keep each statement small without turning one Start into thousands of round trips.
const ENROLL_CHUNK = 500

/**
 * Enroll MANY Space contacts into ONE of the Space's drip sequences, the "Start sequence" path
 * (SCAN-707). The per-contact primitive above makes four serial round trips per contact, two of which
 * (the sequence, the steps) answer the same for every contact, so a 3,000-contact audience ran about
 * 12,000 queries inside one server action and could die partway. This reads the sequence once, the
 * steps once, takes the emails the audience resolver already returned (it is pinned to space_id, so
 * tenancy holds), and upserts in chunks with the same onConflict + ignoreDuplicates, counting only
 * the rows that came back. FAIL-SAFE: a chunk error is logged and the count so far is returned.
 */
export async function enrollContactsInSequence(
  spaceId: string,
  sequenceId: string,
  recipients: readonly {
    contactId: string
    email: string
    /** LIVE-2937: a personal sequence's opener for this person, and the merge-field facts (context). */
    personalLine?: string | null
    context?: Record<string, unknown> | null
  }[],
): Promise<{ enrolled: number }> {
  if (!spaceId || !sequenceId || recipients.length === 0) return { enrolled: 0 }
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            eq: (col: string, val: string) => {
              maybeSingle: () => Promise<{ data: Row | null; error: unknown }>
              order: (col: string, o: { ascending: boolean }) => Promise<{ data: Row[] | null; error: unknown }>
            }
          }
        }
        upsert: (
          rows: Row[],
          opts: { onConflict: string; ignoreDuplicates: boolean },
        ) => { select: (c: string) => Promise<{ data: Row[] | null; error: unknown }> }
      }
    }

    const { data: seq } = await db
      .from('space_drip_sequences')
      .select('id, enabled, autopilot_kind')
      .eq('id', sequenceId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (!seq || seq.enabled === false) return { enrolled: 0 }
    // EMAIL-134: a timed Autopilot starter follows one RSVP or booking; started on a whole list it would
    // have no moment to time against, so it only ever enrolls through its trigger.
    const timed = autopilotStarter(seq.autopilot_kind)
    if (timed && timed.anchor.kind !== 'now') return { enrolled: 0 }

    const { data: stepRows } = await db
      .from('space_drip_steps')
      .select('step_order, delay_hours, enabled')
      .eq('space_id', spaceId)
      .eq('sequence_id', sequenceId)
      .order('step_order', { ascending: true })
    const first = (stepRows ?? [])
      .filter((s) => s.enabled !== false)
      .sort((a, b) => Number(a.step_order) - Number(b.step_order))[0]
    if (!first) return { enrolled: 0 }

    const stepOrder = Number(first.step_order) || 1
    const delayHours = normalizeDelayHours(first.delay_hours)
    const nextRunAt = new Date(Date.now() + delayHours * 3_600_000).toISOString()

    // One row per contact with a usable address; duplicates in the audience collapse here so the
    // upsert never sees the same (sequence, contact) twice in one statement.
    const seen = new Set<string>()
    const rows: Row[] = []
    const personal = recipients.some((r) => !!r.personalLine || !!r.context)
    for (const r of recipients) {
      const email = typeof r.email === 'string' ? r.email.trim().toLowerCase() : ''
      if (!r.contactId || !email || seen.has(r.contactId)) continue
      seen.add(r.contactId)
      const row: Row = {
        space_id: spaceId,
        sequence_id: sequenceId,
        contact_id: r.contactId,
        email,
        current_step: stepOrder,
        next_run_at: nextRunAt,
        status: 'enrolled',
      }
      // LIVE-2937: only a caller that carries them writes the personal columns, so the audience path's
      // rows are exactly what they were. When any row carries them every row does (one batch upsert sends
      // one column list, and context is NOT NULL).
      if (personal) {
        row.personal_line = r.personalLine?.trim() || null
        row.context = r.context && typeof r.context === 'object' ? r.context : {}
      }
      rows.push(row)
    }

    let enrolled = 0
    for (let i = 0; i < rows.length; i += ENROLL_CHUNK) {
      const chunk = rows.slice(i, i + ENROLL_CHUNK)
      const { data, error } = await db
        .from('space_drip_enrollments')
        .upsert(chunk, { onConflict: 'sequence_id,contact_id', ignoreDuplicates: true })
        .select('contact_id')
      if (error) {
        log.error('spaces.drip.bulk_enroll_failed', { spaceId, sequenceId, chunk: i / ENROLL_CHUNK, error: briefError(error) })
        return { enrolled }
      }
      enrolled += (data ?? []).length
    }
    return { enrolled }
  } catch (err) {
    log.error('spaces.drip.bulk_enroll_threw', { spaceId, sequenceId, error: briefError(err) })
    return { enrolled: 0 }
  }
}

// ── TRIGGER DISPATCH ──────────────────────────────────────────────────────────────────────────────

/** One enabled rule the dispatcher considers, as read off space_automation_rules. */
interface TriggerRule {
  id: string
  action_config: unknown
}

/** Pull a target sequence id out of a rule's action_config, if the rule names one. The surface's
 *  EmailAudienceConfig does not carry a sequenceId today, so this reads an OPTIONAL `sequenceId`
 *  (forward-compatible: a rule that targets a drip sequence sets it). Returns null when absent. */
function ruleSequenceId(config: unknown): string | null {
  if (!config || typeof config !== 'object') return null
  const raw = (config as Record<string, unknown>).sequenceId
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
}

/** Resolve the Space contact id for a member PROFILE (member.joined carries a profileId, not a contact
 *  id). Reads THIS Space's contacts by (space_id, profile_id). FAIL-SAFE to null: a member with no
 *  contact row in this Space simply doesn't enroll. */
async function resolveContactByProfile(spaceId: string, profileId: string): Promise<string | null> {
  try {
    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            eq: (col: string, val: string) => { maybeSingle: () => Promise<{ data: { id?: string } | null }> }
          }
        }
      }
    }
    const { data } = await db
      .from('contacts')
      .select('id')
      .eq('space_id', spaceId)
      .eq('profile_id', profileId)
      .maybeSingle()
    return typeof data?.id === 'string' && data.id.length ? data.id : null
  } catch {
    return null
  }
}

/**
 * Fire a Space CRM trigger. FIRE-SAFE: never throws (the hard rule) so a rule error never breaks the
 * CRM event that fired it. For the given (spaceId, event, contact) it finds every ENABLED rule on
 * that trigger and runs its action:
 *   • A rule that names a target `sequenceId` (action_config.sequenceId) ENROLLS the contact into that
 *     drip sequence (enrollContactInSequence, itself idempotent + space-scoped).
 *   • A rule with no named sequence is a one-shot 'email_audience' action; the surface's send path
 *     (the campaign send seam) owns that today, so the dispatcher records the match and moves on (no
 *     inline send here — the runner's ONE send path is the drip cron, keeping anti-spam gating in one
 *     place). A future one-shot action wraps a single-step ad-hoc sequence.
 *
 * The event's subject is a Space contact: pass its `contactId` directly, OR pass a `profileId` (e.g.
 * member.joined) and the dispatcher resolves this Space's contact row for that member. When neither
 * resolves to a Space contact the dispatcher no-ops. Reads are space_id-scoped.
 */
export async function fireSpaceTrigger(
  spaceId: string,
  event: SpaceAutomationTrigger,
  input: {
    contactId?: string | null
    profileId?: string | null
    /** EMAIL-131: merge-field facts about the moment, written onto a new enrollment. */
    context?: Record<string, string> | null
  } = {},
): Promise<void> {
  if (!spaceId || !event) return
  try {
    let contactId = input.contactId?.trim() || null
    if (!contactId && input.profileId?.trim()) {
      contactId = await resolveContactByProfile(spaceId, input.profileId.trim())
    }
    if (!contactId) return

    const db = createAdminClient() as unknown as {
      from: (t: string) => {
        select: (c: string) => {
          eq: (col: string, val: string) => {
            eq: (col: string, val: string) => {
              eq: (col: string, val: boolean) => Promise<{ data: TriggerRule[] | null; error: unknown }>
            }
          }
        }
      }
    }

    // Every ENABLED rule on this trigger for THIS Space. A cross-space rule is never reached (space_id
    // filter first). A disabled rule is skipped (enabled = true filter).
    const { data: rules, error } = await db
      .from('space_automation_rules')
      .select('id, action_config')
      .eq('space_id', spaceId)
      .eq('trigger_event', event)
      .eq('enabled', true)
    if (error || !rules || rules.length === 0) return

    for (const rule of rules) {
      const sequenceId = ruleSequenceId(rule.action_config)
      if (sequenceId) {
        // Enroll the contact into the rule's targeted drip sequence (idempotent + fail-safe).
        await enrollContactInSequence(spaceId, sequenceId, contactId, input.context ?? null)
      }
      // A rule with no target sequence is a one-shot email action; the drip cron is the ONLY send path
      // in the runner, so there is nothing to enroll and nothing to send here. Left as a no-op by design.
    }
  } catch (err) {
    // FIRE-SAFE: swallow. A rule/DB error must never surface into the CRM event that fired the trigger.
    log.error('spaces.drip.fire_trigger_threw', { spaceId, event, error: briefError(err) })
  }
}

// ── STOP RULES (LIVE-2930) ──────────────────────────────────────────────────────────────────────────
// A drip is a conversation opener, so the moment the person answers it in any way it must stop: they
// replied, booked a time, claimed their event, unsubscribed, bounced or complained. Each of those seams
// calls stopDripEnrollments best-effort (it never throws). A 'sending' row is stopped too: the runner's
// advance and hold only write a row it still holds in 'sending', so a stop landing mid-pass is not undone.

/** Why an enrollment stopped. Free text in the DB; these are the ones the seams write. */
type DripStopReason = 'replied' | 'booked' | 'claimed' | 'unsubscribed' | 'bounced' | 'complaint'

/** Who to stop: the conversation a reply landed in, or a person in a Space (by contact, member or
 *  address), or an address everywhere (a global suppression has no Space). */
interface DripStopTarget {
  spaceId?: string | null
  contactId?: string | null
  profileId?: string | null
  email?: string | null
  conversationId?: string | null
  reason: DripStopReason
}

/** One update filter the stop runs. */
type DripStopFilter =
  | { conversationId: string }
  | { spaceId: string; contactId: string }
  | { spaceId: string | null; email: string }

/** The filters a stop target resolves to, most precise first. A target that names nobody gives none; an
 *  address is lower-cased; a contact counts only inside a Space. Pure. */
export function dripStopFilters(t: Omit<DripStopTarget, 'reason' | 'profileId'>): DripStopFilter[] {
  const out: DripStopFilter[] = []
  const spaceId = t.spaceId?.trim() || null
  const conversationId = t.conversationId?.trim()
  const contactId = t.contactId?.trim()
  const email = t.email?.trim().toLowerCase()
  if (conversationId) out.push({ conversationId })
  if (spaceId && contactId) out.push({ spaceId, contactId })
  if (email && email.includes('@')) out.push({ spaceId, email })
  return out
}

/** The stop reason a suppression records: a bounce, a complaint, else an unsubscribe. Pure. */
export function dripStopReasonForSuppression(reason: string): DripStopReason {
  const r = (reason ?? '').toLowerCase()
  if (r.includes('bounce')) return 'bounced'
  if (r === 'complaint') return 'complaint'
  return 'unsubscribed'
}

/**
 * Stop every LIVE enrollment ('enrolled' or 'sending') the target names, stamping stop_reason. Best-effort
 * and fire-safe: never throws; returns how many rows it stopped (0 on any error).
 */
export async function stopDripEnrollments(target: DripStopTarget): Promise<number> {
  try {
    let contactId = target.contactId ?? null
    if (!contactId && target.spaceId && target.profileId) {
      contactId = await resolveContactByProfile(target.spaceId, target.profileId)
    }
    const filters = dripStopFilters({ ...target, contactId })
    if (filters.length === 0) return 0
    type Q = {
      eq: (c: string, v: string) => Q
      ilike: (c: string, v: string) => Q
      in: (c: string, v: string[]) => Q
      select: (c: string) => Promise<{ data: { id: string }[] | null; error: unknown }>
    }
    const db = createAdminClient() as unknown as {
      from: (t: string) => { update: (p: Record<string, unknown>) => Q }
    }
    let stopped = 0
    for (const f of filters) {
      let q = db
        .from('space_drip_enrollments')
        .update({ status: 'stopped', stop_reason: target.reason })
        .in('status', ['enrolled', 'sending'])
      if ('conversationId' in f) q = q.eq('conversation_id', f.conversationId)
      else if ('contactId' in f) q = q.eq('space_id', f.spaceId).eq('contact_id', f.contactId)
      else {
        if (f.spaceId) q = q.eq('space_id', f.spaceId)
        q = q.ilike('email', escapeLike(f.email))
      }
      const { data, error } = await q.select('id')
      if (error) {
        log.warn('spaces.drip.stop_failed', { reason: target.reason, error: briefError(error) })
        continue
      }
      stopped += (data ?? []).length
    }
    if (stopped > 0) log.info('spaces.drip.stopped', { reason: target.reason, stopped })
    return stopped
  } catch (err) {
    log.warn('spaces.drip.stop_threw', { reason: target.reason, error: briefError(err) })
    return 0
  }
}
