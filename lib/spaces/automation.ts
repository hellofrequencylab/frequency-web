// PER-SPACE AUTOMATION (R5, business-accounts Automation). The library + action implementations behind
// the Space automation surface: simple trigger -> action RULES and ordered DRIP SEQUENCES over the
// Space's OWN contacts / segments. The per-Space analog of lib/automations.ts (root rules) and
// lib/nurture/* (persona sequences), following the exact shape of lib/spaces/segments.ts: pure
// validation helpers (no Supabase/Next imports, unit-testable), a thin IO layer of untyped admin-client
// reads/writes over three tables (space_automation_rules / space_drip_sequences / space_drip_steps, not
// in the generated DB types yet, ADR-246), then the action implementations as plain async functions.
// This module has NO 'use server' directive so it can ALSO export the pure helpers + types the surfaces
// import; the thin 'use server' wrappers the CLIENT calls live in lib/spaces/automation-actions.ts.
//
// TENANCY + AUTHZ (ADR-246/328/329). A Space A caller never sees or edits Space B's rules / sequences:
// every READ filters `space_id = spaceId`, and every single-row read ALSO filters space_id so a cross-
// space id leaks nothing. WRITES are gated on canEditProfile (owner / admin / editor) via
// getSpaceCapabilities AND re-validate the row belongs to the Space before mutating (the update/delete
// bind both id AND space_id). Reads FAIL-SAFE (empty / null); writes FAIL-CLOSED on a permission miss.
//
// GATE: the automation SURFACE asks spaceAutomationAllowed (lib/spaces/automation-access.ts), open on
// every plan since ADR-1709 and metered instead; the surface enforces that. These server actions independently gate every write on
// canEditProfile, so the data layer is safe even if a surface forgets.

import { sentSteps, sequenceStepStats, type StatsEnrollment, type StepStat } from '@/lib/spaces/sequence-step-stats'
import type { ListDirectSend, StepSends } from '@/lib/spaces/email-list-core'
import { parseDripLinkTitle } from '@/lib/spaces/drip-click'
import { dripLinkSourceTag } from '@/lib/spaces/drip-merge'
import { createAdminClient } from '@/lib/supabase/admin'
import { getMyProfileId } from '@/lib/auth'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { checkActiveAutomationMeter } from '@/lib/spaces/counted-meters'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { createHash } from 'node:crypto'
import { storedAudience } from './stored-audience'
import { definitionToFilter, resolveAudience } from '@/lib/spaces/audiences'
import { enrollContactsInSequence } from '@/lib/spaces/drip-enroll'
import { fixHeldDripEmail, skipHeldDripEmail, type HeldDripEmail } from '@/lib/spaces/drip-held'
import { answerDripApproval, normalizeApprovalMode, undoDripApproval } from '@/lib/spaces/drip-approval'
import { LIFECYCLE_EMAILS } from '@/lib/lifecycle/registry'
import { BUILTIN_SEGMENTS } from '@/lib/studio/campaigns'
import { isQuietSegment, quietReengageEnabled, QUIET_SEGMENT_DAYS } from '@/lib/email-studio/quiet'
import { isSendingLeaseStale } from '@/lib/messaging/status'
import { WELCOME_KIND } from '@/lib/crm/welcome'
import { HOME_TZ } from '@/lib/time/home-zone'
import {
  loadDealEnrollQueue,
  enrollApprovedDeals,
  type DealQueue,
  type DealEnrollApproval,
} from '@/lib/crm/deal-enroll'
import {
  normalizeDripMode,
  normalizeFromName,
  normalizeDailyCap,
  outreachFromAddress,
  personalEmailBody,
  PERSONAL_DAILY_CAP_MAX,
  type DripMode,
} from '@/lib/spaces/drip-personal'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'
import { isSpaceEmailEnabled } from '@/lib/spaces/email'
import { envFlag, envStringOrNull } from '@/lib/env/string'
import { getCachedUser } from '@/lib/auth'
import { CREATOR_CALL_SPACE_SLUG, WALKTHROUGH_SERVICE_IDS } from '@/lib/events/creator-call'
import { buildFunnelScorecard, scorecardSince, type FunnelScorecard } from '@/lib/funnels/scorecard'
import { FOUNDER_DAILY_CAP, FOUNDER_FROM_NAME, founderSequenceSeeds } from '@/lib/crm/founder-outreach-copy'
import {
  SPACE_AUTOMATION_TRIGGERS,
  SPACE_AUTOMATION_ACTIONS,
  SPACE_AUTOMATION_TEMPLATES,
  fillTemplateLinks,
  type SpaceAutomationTrigger,
  type SpaceAutomationAction,
  type EmailAudienceConfig,
  type SpaceAutomationRule,
  type SpaceDripStep,
  type SpaceDripSequence,
  type SpaceAutomationTemplate,
} from '@/lib/spaces/automation-types'

// The client-safe types + constants live in ./automation-types (no server-only imports) so a CLIENT
// component can import them without pulling this server-only IO module into the client bundle. This
// module RE-EXPORTS them so server callers keep one import surface.
export {
  SPACE_AUTOMATION_TRIGGERS,
  SPACE_AUTOMATION_ACTIONS,
  SPACE_AUTOMATION_TEMPLATES,
  type SpaceAutomationTrigger,
  type SpaceAutomationAction,
  type EmailAudienceConfig,
  type SpaceAutomationRule,
  type SpaceDripStep,
  type SpaceDripSequence,
  type SpaceAutomationTemplate,
}

const MAX_NAME_LEN = 80
const MAX_SUBJECT_LEN = 200
const MAX_BODY_LEN = 50_000
const MAX_DELAY_HOURS = 24 * 365 // one year — a generous, non-overflowing ceiling.

// ── PURE: validation / normalization (no IO, testable) ──────────────────────────────────────────

/** Trim + length-cap a name; '' if absent/blank (the caller rejects an empty name). Pure. */
export function normalizeName(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_NAME_LEN) : ''
}

/** Trim + length-cap a subject; '' if absent/blank. Pure. */
export function normalizeSubject(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_SUBJECT_LEN) : ''
}

/** Length-cap a body, preserving newlines. Pure. */
export function normalizeBody(raw: unknown): string {
  return typeof raw === 'string' ? raw.slice(0, MAX_BODY_LEN) : ''
}

/** Coerce a delay to a non-negative integer hour count within the ceiling. Pure, fail-safe: a
 *  missing / negative / huge / non-numeric value clamps to a safe default (24h) or the ceiling. */
export function normalizeDelayHours(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n) || n < 0) return 24
  return Math.min(Math.floor(n), MAX_DELAY_HOURS)
}

/** A known trigger, or null. Pure, fail-safe. */
export function normalizeTrigger(raw: unknown): SpaceAutomationTrigger | null {
  return typeof raw === 'string' && (SPACE_AUTOMATION_TRIGGERS as readonly string[]).includes(raw)
    ? (raw as SpaceAutomationTrigger)
    : null
}

/** A known action, or null. Pure, fail-safe. Today only 'email_audience'. */
export function normalizeAction(raw: unknown): SpaceAutomationAction | null {
  return typeof raw === 'string' && (SPACE_AUTOMATION_ACTIONS as readonly string[]).includes(raw)
    ? (raw as SpaceAutomationAction)
    : null
}

/** Normalize a stored/proposed action_config to a safe EmailAudienceConfig. Pure. */
export function normalizeEmailConfig(raw: unknown): EmailAudienceConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    audience: definitionToFilter(obj.audience),
    subject: normalizeSubject(obj.subject),
    body: normalizeBody(obj.body),
  }
}

/** Validate a rule create/update payload. Returns the clean fields or an error string. Pure: the single
 *  place "what makes a valid rule" is decided, so the action + tests agree. */
export function validateRule(
  name: unknown,
  trigger: unknown,
  action: unknown,
  config: unknown,
):
  | { name: string; trigger: SpaceAutomationTrigger; action: SpaceAutomationAction; config: EmailAudienceConfig }
  | { error: string } {
  const cleanName = normalizeName(name)
  if (!cleanName) return { error: 'Give your rule a name.' }
  const trig = normalizeTrigger(trigger)
  if (!trig) return { error: 'Pick a trigger for your rule.' }
  const act = normalizeAction(action)
  if (!act) return { error: 'Pick an action for your rule.' }
  const cfg = normalizeEmailConfig(config)
  if (!cfg.subject) return { error: 'Give the email a subject.' }
  if (!cfg.body.trim()) return { error: 'Write the email your rule sends.' }
  return { name: cleanName, trigger: trig, action: act, config: cfg }
}

/** Validate a drip-step payload. Returns the clean fields or an error string. Pure. */
export function validateStep(
  subject: unknown,
  body: unknown,
  delayHours: unknown,
): { subject: string; body: string; delayHours: number } | { error: string } {
  const s = normalizeSubject(subject)
  if (!s) return { error: 'Give the step a subject.' }
  const b = normalizeBody(body)
  if (!b.trim()) return { error: 'Write the step message.' }
  return { subject: s, body: b, delayHours: normalizeDelayHours(delayHours) }
}

// ── IO: the untyped admin-client seam (the three tables aren't in the generated types yet, ADR-246) ──

type Row = Record<string, unknown>
type Query = {
  select: (cols: string) => Query
  eq: (col: string, val: string) => Query
  in: (col: string, vals: string[]) => Query
  gte: (col: string, val: string) => Query
  lt: (col: string, val: string) => Query
  is: (col: string, val: null) => Query
  not: (col: string, op: string, val: string) => Query
  or: (filter: string) => Query
  limit: (n: number) => Query
  range: (from: number, to: number) => Query
  order: (col: string, opts: { ascending: boolean }) => Query
  insert: (rows: Row[]) => Query
  update: (patch: Row) => Query
  delete: () => Query
  maybeSingle: () => Promise<{ data: Row | null; error: unknown }>
  then: (resolve: (r: { data: Row[] | null; error: unknown }) => unknown, reject?: (e: unknown) => unknown) => Promise<unknown>
}

function table(name: string): Query {
  const db = createAdminClient() as unknown as { from: (t: string) => Query }
  return db.from(name)
}

const RULE_COLS = 'id, name, trigger_event, action_type, action_config, enabled, created_at, space_id'
const SEQ_COLS = 'id, name, audience, enabled, created_at, space_id'
const STEP_COLS = 'id, sequence_id, space_id, step_order, delay_hours, subject, body, enabled'
// LIVE-2930: the personal-mode columns. Lists read them when they exist and fall back to the columns
// above on a database without them, so the surface never goes empty between merge and apply.
const SEQ_COLS_PERSONAL = `${SEQ_COLS}, mode, from_name, daily_cap, approval_mode`
const STEP_COLS_PERSONAL = `${STEP_COLS}, reply_in_thread`
// EMAIL-167: the condition step columns, read first and dropped on a database without them.
const STEP_COLS_BRANCH = `${STEP_COLS_PERSONAL}, kind, skip_to`
// EMAIL-202: whether a step was designed in the Email app writer, read first and dropped on a database without it.
const STEP_COLS_DESIGN = `${STEP_COLS_BRANCH}, block_json`

/** The sequence a rule enrolls into (EMAIL-166), read off its stored action config. */
function ruleSequenceId(raw: unknown): string | null {
  const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).sequenceId : null
  return typeof id === 'string' && id ? id : null
}

function mapRule(r: Row): SpaceAutomationRule {
  return {
    id: String(r.id),
    name: String(r.name ?? ''),
    triggerEvent: normalizeTrigger(r.trigger_event) ?? 'contact.created',
    actionType: normalizeAction(r.action_type) ?? 'email_audience',
    config: normalizeEmailConfig(r.action_config),
    enabled: r.enabled !== false,
    createdAt: (r.created_at as string) ?? null,
    sequenceId: ruleSequenceId(r.action_config),
  }
}

function mapStep(r: Row): SpaceDripStep {
  return {
    id: String(r.id),
    order: typeof r.step_order === 'number' ? r.step_order : Number(r.step_order) || 1,
    delayHours: normalizeDelayHours(r.delay_hours),
    subject: String(r.subject ?? ''),
    body: String(r.body ?? ''),
    enabled: r.enabled !== false,
    replyInThread: r.reply_in_thread === true,
    kind: r.kind === 'condition' ? 'condition' : 'email',
    skipTo: typeof r.skip_to === 'number' && r.skip_to >= 1 ? r.skip_to : null,
    designed: r.block_json !== null && r.block_json !== undefined,
  }
}

/**
 * Validate a sequence's send settings (LIVE-2930). Marketing carries no person, cap or thread. Personal
 * needs nothing extra (the From name falls back to the Space name, the cap to 30) but cleans what it gets:
 * a From name with no header-breaking characters, and a whole-number cap from 1 to 30. Pure.
 */
export function validateSequenceSettings(input: {
  mode?: unknown
  fromName?: unknown
  dailyCap?: unknown
}): { mode: DripMode; fromName: string | null; dailyCap: number | null } | { error: string } {
  const mode = normalizeDripMode(input.mode)
  if (input.mode !== undefined && input.mode !== null && input.mode !== mode) {
    return { error: 'Pick how this sequence sends.' }
  }
  if (mode === 'marketing') return { mode, fromName: null, dailyCap: null }
  const rawCap = input.dailyCap
  const hasCap = rawCap !== undefined && rawCap !== null && rawCap !== ''
  if (hasCap) {
    const n = Number(rawCap)
    if (!Number.isInteger(n) || n < 1 || n > PERSONAL_DAILY_CAP_MAX) {
      return { error: `Set a daily limit from 1 to ${PERSONAL_DAILY_CAP_MAX}.` }
    }
  }
  return { mode, fromName: normalizeFromName(input.fromName), dailyCap: hasCap ? normalizeDailyCap(rawCap) : null }
}

// ── Shared authz: resolve the Space + the editor gate in one place ──────────────────────────────

async function requireSpaceEditor(spaceId: string): Promise<{ ok: true } | ActionResult<never>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage automation.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to manage automation for this space.')
  return { ok: true }
}

/** Editor gate PLUS the automation access check (spaceAutomationAllowed; free floor since ADR-1709). Used by
 *  the RUNNER-facing action (starting a sequence), which is the live automation lever — not just a rule
 *  edit — so it must be gated on the plan entitlement as well as the editor role. Fail-closed. */
async function requireAutomationEditor(spaceId: string): Promise<{ ok: true } | ActionResult<never>> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage automation.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')
  const caps = await getSpaceCapabilities(space, profileId, { freshMembership: true })
  if (!caps.canEditProfile)
    return fail('You do not have permission to manage automation for this space.')
  if (!(await spaceAutomationAllowed(space)))
    return fail('Automation is not available on this space plan.')
  return { ok: true }
}

// ── RULES: list / create / toggle / delete ──────────────────────────────────────────────────────

/** A Space's automation rules, newest first. Filters space_id. Service-role; the CALLER gates
 *  authorization. FAIL-SAFE to []. */
export async function listSpaceRules(spaceId: string): Promise<SpaceAutomationRule[]> {
  if (!spaceId) return []
  try {
    return await new Promise<SpaceAutomationRule[]>((resolve) => {
      table('space_automation_rules')
        .select(RULE_COLS)
        .in('trigger_event', [...SPACE_AUTOMATION_TRIGGERS])
        .eq('space_id', spaceId)
        .order('created_at', { ascending: false })
        .then(({ data, error }) => {
          if (error || !data) return resolve([])
          resolve(data.map(mapRule))
        }, () => resolve([]))
    })
  } catch {
    return []
  }
}

/** Create a rule. Gated on canEditProfile. Validated. Stamps space_id + created_by. */
export async function createSpaceRule(
  spaceId: string,
  input: { name: unknown; trigger: unknown; action: unknown; config: unknown },
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const valid = validateRule(input.name, input.trigger, input.action, input.config)
  if ('error' in valid) return fail(valid.error)

  const createdBy = await getMyProfileId()
  try {
    const { data, error } = await table('space_automation_rules')
      .insert([
        {
          space_id: spaceId,
          name: valid.name,
          trigger_event: valid.trigger,
          action_type: valid.action,
          action_config: valid.config,
          created_by: createdBy,
        },
      ])
      .select(RULE_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not create the rule. Try again.')
    return ok({ id: String(data.id) })
  } catch {
    return fail('Could not create the rule. Try again.')
  }
}

/** Turn a rule on / off. Gated on canEditProfile AND the rule belonging to the Space (write binds both
 *  id AND space_id). Fail-closed. */
export async function setSpaceRuleEnabled(
  spaceId: string,
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { error } = await table('space_automation_rules')
      .update({ enabled })
      .in('trigger_event', [...SPACE_AUTOMATION_TRIGGERS])
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not update the rule. Try again.')
  } catch {
    return fail('Could not update the rule. Try again.')
  }
  return ok()
}

/** Delete a rule. Gated on canEditProfile AND the rule belonging to the Space. Fail-closed. */
export async function deleteSpaceRule(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { error } = await table('space_automation_rules')
      .delete()
      .in('trigger_event', [...SPACE_AUTOMATION_TRIGGERS])
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not delete the rule. Try again.')
  } catch {
    return fail('Could not delete the rule. Try again.')
  }
  return ok()
}

// ── DRIP SEQUENCES: list (with steps) / create / addStep / deleteStep / toggle / delete ──────────

/** A Space's drip sequences with their ordered steps, newest sequence first. Both reads filter
 *  space_id. FAIL-SAFE to []. */
export async function listSpaceSequences(spaceId: string): Promise<SpaceDripSequence[]> {
  if (!spaceId) return []
  try {
    // LIVE-2930: the personal columns first; on an error (a database without them) the original columns.
    const readRows = (name: string, cols: string, orderBy: string, ascending: boolean) =>
      new Promise<Row[] | null>((resolve) => {
        table(name)
          .select(cols)
          .eq('space_id', spaceId)
          .order(orderBy, { ascending })
          .then(({ data, error }) => resolve(error || !data ? null : data), () => resolve(null))
      })
    const seqRows =
      (await readRows('space_drip_sequences', SEQ_COLS_PERSONAL, 'created_at', false)) ??
      (await readRows('space_drip_sequences', SEQ_COLS, 'created_at', false)) ??
      []
    if (seqRows.length === 0) return []

    // Load ALL steps for this Space in one query (space_id-scoped), then group by sequence. Ordered by
    // step_order so each sequence's steps read top to bottom.
    const stepRows =
      (await readRows('space_drip_steps', STEP_COLS_DESIGN, 'step_order', true)) ??
      (await readRows('space_drip_steps', STEP_COLS_BRANCH, 'step_order', true)) ??
      (await readRows('space_drip_steps', STEP_COLS_PERSONAL, 'step_order', true)) ??
      (await readRows('space_drip_steps', STEP_COLS, 'step_order', true)) ??
      []
    const stepsBySeq = new Map<string, SpaceDripStep[]>()
    for (const s of stepRows) {
      const key = String(s.sequence_id)
      const list = stepsBySeq.get(key) ?? []
      list.push(mapStep(s))
      stepsBySeq.set(key, list)
    }

    return seqRows.map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ''),
      audience: storedAudience(r.audience),
      enabled: r.enabled !== false,
      steps: stepsBySeq.get(String(r.id)) ?? [],
      createdAt: (r.created_at as string) ?? null,
      mode: normalizeDripMode(r.mode),
      fromName: normalizeFromName(r.from_name),
      dailyCap: typeof r.daily_cap === 'number' ? r.daily_cap : null,
      approvalMode: normalizeApprovalMode(r.approval_mode),
    }))
  } catch {
    return []
  }
}

/** Read one sequence row PINNED to a Space (cross-space id -> null). FAIL-SAFE. */
async function readSequence(id: string, spaceId: string): Promise<Row | null> {
  try {
    const { data, error } = await table('space_drip_sequences')
      .select(SEQ_COLS)
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return null
    return data
  } catch {
    return null
  }
}

/** Create an (empty) drip sequence. Gated on canEditProfile. Steps are added separately. */
export async function createSpaceSequence(
  spaceId: string,
  input: { name: unknown; audience?: unknown; mode?: unknown; fromName?: unknown; dailyCap?: unknown },
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const name = normalizeName(input.name)
  if (!name) return fail('Give your sequence a name.')
  const audience = storedAudience(input.audience)
  if (audience.segmentId) {
    const segment = await Promise.resolve(table('space_segments').select('id').eq('space_id', spaceId)
      .eq('id', audience.segmentId).maybeSingle()).catch(() => null)
    if (!segment?.data || segment.error) return fail('Choose a saved segment from this Space.')
  }
  const settings = validateSequenceSettings(input)
  if ('error' in settings) return fail(settings.error)

  const createdBy = await getMyProfileId()
  // A marketing sequence writes exactly the row it always did; only a personal one names the new columns.
  const personal =
    settings.mode === 'personal'
      ? { mode: 'personal', from_name: settings.fromName, daily_cap: settings.dailyCap }
      : {}
  try {
    const { data, error } = await table('space_drip_sequences')
      .insert([{ space_id: spaceId, name, audience, created_by: createdBy, ...personal }])
      .select(SEQ_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not create the sequence. Try again.')
    return ok({ id: String(data.id) })
  } catch {
    return fail('Could not create the sequence. Try again.')
  }
}

/** Change how a sequence sends (LIVE-2930): marketing or personal, the From name and the daily limit.
 *  Gated on canEditProfile AND the sequence belonging to the Space (the write binds id AND space_id). */
export async function updateSpaceSequenceSettings(
  spaceId: string,
  id: string,
  input: { mode?: unknown; fromName?: unknown; dailyCap?: unknown },
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const settings = validateSequenceSettings(input)
  if ('error' in settings) return fail(settings.error)
  try {
    const { error } = await table('space_drip_sequences')
      .update({ mode: settings.mode, from_name: settings.fromName, daily_cap: settings.dailyCap })
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not update the sequence. Try again.')
  } catch {
    return fail('Could not update the sequence. Try again.')
  }
  return ok()
}

/** Ask me first (EMAIL-132): 'ask' holds each email of this sequence for the owner's OK, 'auto' sends on
 *  schedule. Gated on canEditProfile AND the sequence belonging to the Space (the write binds id AND space_id). */
export async function setSpaceSequenceApproval(spaceId: string, id: string, mode: unknown): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { error } = await table('space_drip_sequences')
      .update({ approval_mode: normalizeApprovalMode(mode) })
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not update the sequence. Try again.')
  } catch {
    return fail('Could not update the sequence. Try again.')
  }
  return ok()
}

/**
 * EMAIL-167: add the one condition step ("If they RSVP to anything") at the end of a sequence. It sends nothing;
 * the runner branches on it (lib/spaces/drip-condition.ts). `skipTo` is where a yes jumps (a later step order),
 * null for "they are done". Gated on canEditProfile; space_id + sequence_id scoped. Fail-closed.
 */
export async function addSequenceCondition(
  spaceId: string,
  sequenceId: string,
  skipTo: unknown,
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const seq = await readSequence(sequenceId, spaceId)
  if (!seq) return fail('Sequence not found.')
  const existing = await new Promise<Row[]>((resolve) => {
    table('space_drip_steps')
      .select('step_order')
      .eq('space_id', spaceId)
      .eq('sequence_id', sequenceId)
      .order('step_order', { ascending: false })
      .then(({ data, error }) => resolve(error || !data ? [] : data), () => resolve([]))
  })
  const nextOrder = existing.length > 0 ? (Number(existing[0].step_order) || 0) + 1 : 1
  const to = typeof skipTo === 'number' && Number.isInteger(skipTo) && skipTo > nextOrder ? skipTo : null
  try {
    const { data, error } = await table('space_drip_steps')
      .insert([
        { sequence_id: sequenceId, space_id: spaceId, step_order: nextOrder, delay_hours: 0, subject: 'If they RSVP to anything', body: '', kind: 'condition', skip_to: to },
      ])
      .select('id')
      .maybeSingle()
    if (error || !data) return fail('Could not add the check. Try again.')
    return ok({ id: String(data.id) })
  } catch {
    return fail('Could not add the check. Try again.')
  }
}

/** EMAIL-167: where a condition's yes jumps: a later step order, or null for "they are done". Gated on
 *  canEditProfile; the step is pinned to the Space and must be a condition. Fail-closed. */
export async function setSequenceConditionSkip(spaceId: string, stepId: string, skipTo: unknown): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const step = await new Promise<Row | null>((resolve) => {
    table('space_drip_steps')
      .select('step_order, kind')
      .eq('id', stepId)
      .eq('space_id', spaceId)
      .maybeSingle()
      .then(({ data, error }) => resolve(error ? null : data), () => resolve(null))
  })
  if (!step || step.kind !== 'condition') return fail('That check was not found.')
  const order = Number(step.step_order) || 0
  if (skipTo !== null && !(typeof skipTo === 'number' && Number.isInteger(skipTo) && skipTo > order)) return fail('Pick an email after the check.')
  try {
    const { error } = await table('space_drip_steps').update({ skip_to: skipTo }).eq('id', stepId).eq('space_id', spaceId).eq('kind', 'condition')
    if (error) return fail('Could not save the check. Try again.')
    return ok()
  } catch {
    return fail('Could not save the check. Try again.')
  }
}

/** Add a step to a sequence. Gated on canEditProfile AND the sequence belonging to the Space (re-read
 *  pinned to space_id; the step row stamps the sequence's space_id for a direct tenancy binding). The
 *  new step is appended (step_order = current max + 1). Fail-closed. */
export async function addSequenceStep(
  spaceId: string,
  sequenceId: string,
  input: { subject: unknown; body: unknown; delayHours: unknown; replyInThread?: unknown },
): Promise<ActionResult<{ id: string }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate

  const seq = await readSequence(sequenceId, spaceId)
  if (!seq) return fail('Sequence not found.')
  // LIVE-2930: a personal step may answer in the thread the first step opened. Written only when set, so a
  // database without the column still takes every ordinary step.
  const thread = input.replyInThread === true ? { reply_in_thread: true } : {}

  const valid = validateStep(input.subject, input.body, input.delayHours)
  if ('error' in valid) return fail(valid.error)

  // Compute the next step_order over THIS sequence's steps (space_id + sequence_id scoped).
  const existing = await new Promise<Row[]>((resolve) => {
    table('space_drip_steps')
      .select('step_order')
      .eq('space_id', spaceId)
      .eq('sequence_id', sequenceId)
      .order('step_order', { ascending: false })
      .then(({ data, error }) => resolve(error || !data ? [] : data), () => resolve([]))
  })
  const nextOrder =
    existing.length > 0 ? (Number(existing[0].step_order) || 0) + 1 : 1

  try {
    const { data, error } = await table('space_drip_steps')
      .insert([
        {
          sequence_id: sequenceId,
          space_id: spaceId,
          step_order: nextOrder,
          delay_hours: valid.delayHours,
          subject: valid.subject,
          body: valid.body,
          ...thread,
        },
      ])
      .select(STEP_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not add the step. Try again.')
    return ok({ id: String(data.id) })
  } catch {
    return fail('Could not add the step. Try again.')
  }
}

/** Edit a step's subject, body, wait and reply-in-thread (LIVE-2936). The same gate and validation as
 *  addSequenceStep; the write binds both id AND space_id, so a step from another Space is "not found".
 *  Fail-closed. */
export async function updateSequenceStep(
  spaceId: string,
  stepId: string,
  input: { subject: unknown; body: unknown; delayHours: unknown; replyInThread?: unknown },
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const valid = validateStep(input.subject, input.body, input.delayHours)
  if ('error' in valid) return fail(valid.error)
  const patch: Row = { subject: valid.subject, body: valid.body, delay_hours: valid.delayHours }
  const write = (p: Row) =>
    table('space_drip_steps').update(p).eq('id', stepId).eq('space_id', spaceId).select('id').maybeSingle()
  try {
    // LIVE-2930: reply_in_thread when the column exists; a plain step still saves on a database without it.
    let { data, error } = await write({ ...patch, reply_in_thread: input.replyInThread === true })
    if (error && input.replyInThread !== true) ({ data, error } = await write(patch))
    if (error) return fail('Could not save the step. Try again.')
    if (!data) return fail('Step not found.')
  } catch {
    return fail('Could not save the step. Try again.')
  }
  return ok()
}

/** Delete a step. Gated on canEditProfile AND the step belonging to the Space (write binds both id AND
 *  space_id). Fail-closed. */
export async function deleteSequenceStep(spaceId: string, stepId: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  try {
    const { error } = await table('space_drip_steps')
      .delete()
      .eq('id', stepId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not delete the step. Try again.')
  } catch {
    return fail('Could not delete the step. Try again.')
  }
  return ok()
}

/** EMAIL-148: whether this sequence is one of the Space's Autopilot follow-ups. Fail-closed: an unreadable
 *  row is treated as a hand-made one, so the meter still asks. */
async function isAutopilotSequence(spaceId: string, id: string): Promise<boolean> {
  try {
    const { data, error } = await table('space_drip_sequences').select('autopilot_kind').eq('id', id).eq('space_id', spaceId).maybeSingle()
    if (error || !data) return false
    return typeof (data as { autopilot_kind?: unknown }).autopilot_kind === 'string'
  } catch {
    return false
  }
}

/** Turn a sequence on / off. Gated on canEditProfile AND the sequence belonging to the Space. */
export async function setSpaceSequenceEnabled(
  spaceId: string,
  id: string,
  enabled: boolean,
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  // Active automations (space_automations_active, LIVE-751): only switching one ON asks. An Autopilot
  // follow-up never uses a slot (EMAIL-148, owner card 2026-12-27), so it switches on without asking.
  if (enabled && !(await isAutopilotSequence(spaceId, id))) {
    const meter = await checkActiveAutomationMeter(spaceId)
    if (!meter.ok) return fail(meter.error)
  }
  try {
    const { error } = await table('space_drip_sequences')
      .update({ enabled })
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not update the sequence. Try again.')
  } catch {
    return fail('Could not update the sequence. Try again.')
  }
  return ok()
}

async function sequenceSnapshot(spaceId: string, sequenceId: string) {
  const { data: seq, error } = await table('space_drip_sequences').select(SEQ_COLS_PERSONAL)
    .eq('id', sequenceId).eq('space_id', spaceId).maybeSingle()
  if (error || !seq?.enabled) throw new Error('Sequence not available')
  const [recipients, steps] = await Promise.all([
    resolveAudience(spaceId, storedAudience(seq.audience), true),
    table('space_drip_steps').select(STEP_COLS_PERSONAL).eq('space_id', spaceId)
      .eq('sequence_id', sequenceId).order('step_order', { ascending: true }),
  ])
  if (steps.error || !steps.data || steps.data.length >= 1000) throw new Error('Steps not available')
  const active = steps.data.map(mapStep).filter(step => step.enabled)
  if (!active.length) throw new Error('No active steps')
  // A stale review must fail even when one contact replaces another at the same count.
  const ids = recipients.map(r => JSON.stringify([r.contactId, r.email])).sort()
  const revision = createHash('sha256').update(JSON.stringify([spaceId, sequenceId, seq, active, ids])).digest('hex')
  return {
    recipients,
    review: {
      revision, count: recipients.length, audience: storedAudience(seq.audience),
      mode: normalizeDripMode(seq.mode), cap: normalizeDailyCap(seq.daily_cap),
      steps: active.map(({ subject, delayHours }) => ({ subject, delayHours })),
    },
  }
}

export type SequenceReview = Awaited<ReturnType<typeof sequenceSnapshot>>['review']
const NO_REVIEW = 'Could not verify the audience and steps. Check the sequence and try again.'

export async function previewSequenceAudience(spaceId: string, sequenceId: string): Promise<ActionResult<SequenceReview>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  try {
    return ok((await sequenceSnapshot(spaceId, sequenceId)).review)
  } catch {
    return fail(NO_REVIEW)
  }
}

/**
 * START a drip sequence over its saved audience: enroll every contact the sequence's audience resolves
 * to into the sequence, at its first step. This is the operator's manual RUNNER lever (the trigger path
 * enrolls on a CRM event; this enrolls the standing audience on demand). Gated on canEditProfile AND the
 * `crm.space.automation` entitlement (requireAutomationEditor). The sequence must belong to THIS Space
 * and be ENABLED. Each enroll is idempotent (a contact already enrolled is a no-op) and space-scoped, so
 * re-running only adds newly-matching contacts. Returns how many were newly enrolled. Fail-closed.
 */
export async function startSequenceForAudience(
  spaceId: string,
  sequenceId: string,
  revision?: string,
): Promise<ActionResult<{ enrolled: number }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate

  const seq = await readSequence(sequenceId, spaceId)
  if (!seq) return fail('Sequence not found.')
  if (seq.enabled === false) return fail('Turn the sequence on before starting it.')

  let recipients: { contactId: string; email: string }[]
  try {
    if (revision !== undefined) {
      const current = await sequenceSnapshot(spaceId, sequenceId)
      if (current.review.revision !== revision) return fail('The audience or steps changed. Review them again before starting.')
      recipients = current.recipients
    } else {
      recipients = await resolveAudience(spaceId, storedAudience(seq.audience), true)
    }
  } catch {
    return fail('Could not resolve the audience. Try again.')
  }
  if (recipients.length === 0) return ok({ enrolled: 0 })

  // SCAN-707: one chunked bulk enroll (the sequence and steps read once, upserts of 500) instead of
  // four serial round trips per contact. The count is the rows that were actually created.
  const { enrolled } = await enrollContactsInSequence(spaceId, sequenceId, recipients)
  return ok({ enrolled })
}

// ── ENROLL FROM DEALS (LIVE-2937) ──────────────────────────────────────────────────────────────────
// The founder outreach review queue. All three take the same gate as Start (editor role AND the automation
// entitlement), because enrolling is the runner lever. Nothing here sends: the drip runner's personal path
// sends later, in its window, under its cap, re-running every consent gate.

/** The review queue for a sequence: lead-stage Deals that fit it, each with a draft line. Reads only. */
export async function dealEnrollQueue(
  spaceId: string,
  sequenceId: string,
  source: string | null,
): Promise<ActionResult<DealQueue>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const queue = await loadDealEnrollQueue(spaceId, sequenceId, source?.trim() || null)
  return queue ? ok(queue) : fail('Could not load Deals for this sequence. Try again.')
}

/** Enroll only the rows the person approved, each with its line and the facts its first email fills from. */
export async function enrollDealsInSequence(
  spaceId: string,
  sequenceId: string,
  approvals: DealEnrollApproval[],
): Promise<ActionResult<{ enrolled: number; leftOut: number }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  if (!Array.isArray(approvals)) return fail('Pick who to enroll.')
  const res = await enrollApprovedDeals(spaceId, sequenceId, approvals)
  return 'error' in res ? fail(res.error) : ok(res)
}

/** Vera's one line for a Deal, for the person to read and edit. */
export async function dealLineWithVera(
  spaceId: string,
  dealId: string,
  /** Vera's drafter (lib/crm/deal-line.ts), handed in by the action so this module carries no AI SDK. */
  draftLine: (spaceId: string, dealId: string, actorProfileId: string) => Promise<string | null>,
): Promise<ActionResult<{ line: string }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Sign in to manage automation.')
  const line = await draftLine(spaceId, dealId, profileId)
  return line ? ok({ line }) : fail('Vera could not write a line for this one. Write it yourself.')
}

// ── HELD BY THE EMAIL CHECK (LIVE-3052) ─────────────────────────────────────────────────────────────
// The steps the drip runner refused to send because the email check blocked them (the console page lists them with
// lib/spaces/drip-held.ts listHeldDripEmails behind its own manage gate). Same gate as Start.

/** Save one person's fixed email for the held step and send it on its way. Refused while it still fails the check. */
export async function fixHeldDripEmailAction(spaceId: string, enrollmentId: string, edit: { subject: string; body: string }): Promise<ActionResult<{ fixed: true }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const res = await fixHeldDripEmail(spaceId, String(enrollmentId ?? ''), edit)
  return 'error' in res ? fail(res.error) : ok({ fixed: true })
}

/** Answer one email an ask-first sequence is holding (EMAIL-132): send it on the next look, or let it pass by. */
export async function answerDripApprovalAction(
  spaceId: string,
  enrollmentId: string,
  answer: 'send' | 'skip',
): Promise<ActionResult<{ answered: 'send' | 'skip' }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const choice = answer === 'skip' ? 'skip' : 'send'
  const res = await answerDripApproval(spaceId, String(enrollmentId ?? ''), choice)
  return 'error' in res ? fail(res.error) : ok({ answered: choice })
}

/** EMAIL-142: take back a Send or Skip within its 10 seconds. Gated like the answer. */
export async function undoDripApprovalAction(spaceId: string, enrollmentId: string): Promise<ActionResult<{ undone: true }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const res = await undoDripApproval(spaceId, String(enrollmentId ?? ''))
  return 'error' in res ? fail(res.error) : ok({ undone: true })
}

/** EMAIL-139: turn one Autopilot row (its sequences) on or off. Behind SPACE_AUTOPILOT_ENABLED. */
export async function setAutopilotRowAction(spaceId: string, sequenceIds: string[], on: boolean): Promise<ActionResult> {
  if (!envFlag('SPACE_AUTOPILOT_ENABLED')) return fail('Autopilot is not open yet.')
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const { setAutopilotSequences } = await import('@/lib/spaces/autopilot-page')
  const done = await setAutopilotSequences(spaceId, Array.isArray(sequenceIds) ? sequenceIds : [], on === true)
  return done ? ok() : fail('Could not change that. Try again.')
}

/** EMAIL-139: give this Space the Autopilot follow-ups that fit it and it does not have yet, each in Ask me first.
 *  How an existing Space opts in (owner 2026-12-26: offer it to existing Spaces too). */
export async function addAutopilotAction(spaceId: string): Promise<ActionResult<{ added: number }>> {
  if (!envFlag('SPACE_AUTOPILOT_ENABLED')) return fail('Autopilot is not open yet.')
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const profileId = await getMyProfileId()
  const [{ readStarterFacts }, { provisionAutopilotStarters }] = await Promise.all([
    import('@/lib/spaces/autopilot-page'),
    import('@/lib/spaces/autopilot-provision'),
  ])
  const added = await provisionAutopilotStarters(spaceId, { createdBy: profileId, facts: await readStarterFacts(spaceId) })
  return added > 0 ? ok({ added }) : fail('Nothing was added. Try again.')
}

/** EMAIL-140: let this Space's Autopilot emails send on their own, or go back to Ask me first. Sending on its own
 *  is behind its own switch (SPACE_AUTOPILOT_SEND_OWN_ENABLED); going back to Ask me first always works. Refused
 *  while recent Autopilot emails are bouncing, since the runner would switch it straight back. */
export async function setAutopilotModeAction(spaceId: string, mode: 'auto' | 'ask'): Promise<ActionResult> {
  if (!envFlag('SPACE_AUTOPILOT_ENABLED')) return fail('Autopilot is not open yet.')
  const next = mode === 'auto' ? 'auto' : 'ask'
  if (next === 'auto' && !envFlag('SPACE_AUTOPILOT_SEND_OWN_ENABLED')) return fail('Sending on its own is not open yet.')
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const { autopilotBouncing, setAutopilotMode } = await import('@/lib/spaces/autopilot-own')
  if (next === 'auto' && (await autopilotBouncing(spaceId))) {
    return fail('Too many recent emails bounced. Keep asking for now, and check your list.')
  }
  return (await setAutopilotMode(spaceId, next)) ? ok() : fail('Could not change that. Try again.')
}

/** Stop this one person's sequence instead of sending the held email. */
export async function skipHeldDripEmailAction(spaceId: string, enrollmentId: string): Promise<ActionResult<{ stopped: true }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const res = await skipHeldDripEmail(spaceId, String(enrollmentId ?? ''))
  return 'error' in res ? fail(res.error) : ok({ stopped: true })
}

// ── TEST SEND: one personal step to the editor's own inbox (LIVE-2938) ───────────────────────────────

/** The sample values a test send fills a step with. `callLink` is the walkthrough booking link. Pure. */
function dripTestMergeValues(callLink: string, siteUrl: string) {
  return dripMergeValues({
    contactName: 'Daniel',
    personalLine: 'I saw your Sunday Sound Bath at the community center and loved the idea.',
    context: { event_name: 'Sunday Sound Bath', claim_link: `${siteUrl}/claim/sample` },
    callLink,
  })
}

/**
 * Send ONE personal step to the signed-in editor's OWN account email, never to a contact (LIVE-2938), so the
 * owner reads exactly what a contact would get: the From name on the outreach address, the step filled with
 * sample merge values, the P.S. way out and the postal line, with "[Test]" before the subject. Works on a
 * paused sequence. It enrolls nobody and touches no stop rule. Gated on canEditProfile and on the step
 * belonging to the Space. With OUTREACH_FROM_DOMAIN unset it sends nothing and says so.
 */
export async function sendSequenceStepTest(
  spaceId: string,
  stepId: string,
): Promise<ActionResult<{ to: string; emailOff: boolean }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const outreach = outreachFromAddress(envStringOrNull('OUTREACH_FROM_DOMAIN'))
  if (!outreach) return fail('The outreach sending address is not set up yet, so nothing was sent.')
  const user = await getCachedUser()
  const to = user?.email?.trim().toLowerCase() ?? ''
  if (!to) return fail('Your account has no email to send the test to.')

  const readOne = (name: string, cols: string, id: string) =>
    new Promise<Row | null>((resolve) => {
      table(name)
        .select(cols)
        .eq('id', id)
        .eq('space_id', spaceId)
        .maybeSingle()
        .then(({ data, error }) => resolve(error ? null : data), () => resolve(null))
    })
  const step = await readOne('space_drip_steps', STEP_COLS, stepId)
  if (!step) return fail('Step not found.')
  const seq = await readOne('space_drip_sequences', SEQ_COLS_PERSONAL, String(step.sequence_id))
  if (!seq || normalizeDripMode(seq.mode) !== 'personal') return fail('Test sends are for personal sequences.')
  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  const [{ SITE_URL }, { CREATOR_CALL_URL }, { buildSpaceUnsubscribeUrl }, { enqueueEmail, listUnsubscribeHeaders }, { formatDisplayName }, { bodyToHtml }] =
    await Promise.all([
      import('@/lib/site'),
      import('@/lib/events/creator-call'),
      import('@/lib/unsubscribe-tokens'),
      import('@/lib/email'),
      import('@/lib/comms/from-address'),
      import('@/lib/comms/email-template'),
    ])
  const values = dripTestMergeValues(CREATOR_CALL_URL, SITE_URL)
  const fromName = formatDisplayName(normalizeFromName(seq.from_name) ?? space.brandName ?? space.name)
  const unsubscribeUrl = buildSpaceUnsubscribeUrl({ baseUrl: SITE_URL, spaceId, email: to })
  const subject = `[Test] ${fillDripMergeFields(String(step.subject ?? ''), values, { inline: true })}`.slice(0, 200)
  const body = personalEmailBody(fillDripMergeFields(String(step.body ?? ''), values), unsubscribeUrl)
  try {
    await enqueueEmail({
      to,
      from: fromName ? `${fromName} <${outreach}>` : outreach,
      subject,
      html: bodyToHtml(body),
      text: body,
      headers: listUnsubscribeHeaders(unsubscribeUrl),
    })
  } catch {
    return fail('Could not send the test. Try again.')
  }
  // The real sends hold while this Space's email switch is off, so say so beside a test that went out. The
  // root Frequency Space is the founder lane (a platform send from Daniel), which that switch never gates.
  const emailOff = space.slug !== CREATOR_CALL_SPACE_SLUG && !(await isSpaceEmailEnabled(spaceId).catch(() => true))
  return ok({ to, emailOff })
}

// ── FOUNDER SEQUENCES: load Daniel's outreach into the Frequency Space (LIVE-2938) ──────────────────

/**
 * Write the four founder sequences (lib/crm/founder-outreach-copy.ts) into the Frequency Space as PERSONAL
 * sequences from Daniel, 30 a day, created OFF: nothing sends until an editor reads one and turns it on.
 * Idempotent by NAME: a sequence already there is left alone (edits Daniel made stay). Steps are plain rows,
 * so the step editor edits them. Gated on canEditProfile; only the Frequency Space takes it.
 */
export async function loadFounderSequences(spaceId: string): Promise<ActionResult<{ added: number }>> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const space = await getSpaceById(spaceId)
  if (!space || space.slug !== CREATOR_CALL_SPACE_SLUG) return fail('Founder sequences load into the Frequency Space only.')

  const have = new Set((await listSpaceSequences(spaceId)).map((s) => s.name))
  const createdBy = await getMyProfileId()
  let added = 0
  for (const seed of founderSequenceSeeds()) {
    if (have.has(seed.name)) continue
    let sequenceId: string
    try {
      const { data, error } = await table('space_drip_sequences')
        .insert([
          {
            space_id: spaceId,
            name: normalizeName(seed.name),
            audience: {},
            enabled: false,
            created_by: createdBy,
            mode: 'personal',
            from_name: FOUNDER_FROM_NAME,
            daily_cap: FOUNDER_DAILY_CAP,
          },
        ])
        .select(SEQ_COLS)
        .maybeSingle()
      if (error || !data) return fail('Could not add the founder sequences. Try again.')
      sequenceId = String(data.id)
    } catch {
      return fail('Could not add the founder sequences. Try again.')
    }
    const rows = seed.steps.map((s) => ({
      sequence_id: sequenceId,
      space_id: spaceId,
      step_order: s.stepOrder,
      delay_hours: normalizeDelayHours(s.delayHours),
      subject: normalizeSubject(s.subject),
      body: normalizeBody(s.body),
      reply_in_thread: s.replyInThread,
    }))
    const { error: stepError } = await new Promise<{ error: unknown }>((resolve) => {
      table('space_drip_steps')
        .insert(rows)
        .then(({ error }) => resolve({ error }), (e) => resolve({ error: e }))
    })
    if (stepError) {
      // No half sequence: drop it so a second press loads it whole.
      await table('space_drip_sequences').delete().eq('id', sequenceId).eq('space_id', spaceId).maybeSingle()
      return fail('Could not add the founder sequence steps. Try again.')
    }
    added++
  }
  return ok({ added })
}

// ── TEMPLATES: one-tap pre-built sequences (ADR-796) ─────────────────────────────────────────────

/** The template with this id, or null. Pure. */
export function automationTemplateById(id: string): SpaceAutomationTemplate | null {
  return SPACE_AUTOMATION_TEMPLATES.find((t) => t.id === id) ?? null
}

/**
 * INSTANTIATE a pre-built template into this Space: create its drip sequence (OFF, so the operator
 * reviews the steps before anything sends), seed the steps in order, and — for a TRIGGERED template
 * (e.g. welcome, onboarding) — wire an enabled rule that auto-enrolls the matching member when the
 * event fires. Gated on canEditProfile.
 *
 * WHY A DIRECT RULE INSERT (not createSpaceRule): a trigger->sequence rule carries only a sequenceId
 * pointer, but createSpaceRule -> validateRule REQUIRES an email subject + body (it validates a one-shot
 * 'email_audience' rule) and would reject the pointer rule. The dispatcher (fireSpaceTrigger) reads
 * action_config.sequenceId, so the rule is written straight to the table with that config.
 *
 * The SEQUENCE's enabled flag is the real on/off switch: the runner's enrollContactInSequence no-ops on
 * a disabled sequence, so even with the rule enabled, nothing enrolls until the operator turns the
 * sequence ON. That matters because the Rules panel was retired (ADR-796) — the operator never sees or
 * toggles the rule; the sequence toggle is their single, visible control.
 *
 * Idempotent by NAME: a template already added (a sequence with its name exists) is not added twice.
 * Returns the new sequence id. Fail-closed on permission; step / rule inserts are best-effort (the
 * sequence is the anchor and always lands first).
 */
/**
 * EMAIL-194 (canvas D6 "New and empty", Draft it): a new sequence started by one moment. The sequence is
 * created OFF with no emails, plus its auto-enroll rule pointing at it; a sequence that is off never enrolls anyone
 * (drip-enroll.ts), so nothing sends until the owner writes an email and turns it on. Gated like a template.
 */
export async function createTriggeredSequence(
  spaceId: string,
  trigger: unknown,
  nameRaw: unknown,
): Promise<ActionResult<{ sequenceId: string }>> {
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate
  const triggerEvent = normalizeTrigger(trigger)
  if (!triggerEvent) return fail('Pick what should start it.')
  const name = normalizeName(nameRaw) || 'New sequence'
  const createdBy = await getMyProfileId()
  let sequenceId: string
  try {
    const { data, error } = await table('space_drip_sequences')
      .insert([{ space_id: spaceId, name, audience: {}, enabled: false, created_by: createdBy }])
      .select(SEQ_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not start the sequence. Try again.')
    sequenceId = String(data.id)
  } catch {
    return fail('Could not start the sequence. Try again.')
  }
  try {
    await table('space_automation_rules')
      .insert([{ space_id: spaceId, name, trigger_event: triggerEvent, action_type: 'email_audience', action_config: { sequenceId }, enabled: true, created_by: createdBy }])
      .then(() => undefined)
  } catch {
    /* best-effort: without it the sequence still works as one started by hand */
  }
  return ok({ sequenceId })
}

export async function instantiateAutomationTemplate(
  spaceId: string,
  templateId: string,
): Promise<ActionResult<{ sequenceId: string }>> {
  // Gated on the automation ENTITLEMENT (not just editor role): instantiating a triggered template writes
  // an ENABLED auto-enroll rule, which is a live automation lever — the same bar startSequenceForAudience
  // holds. The surface already gates render on the entitlement; this closes the direct-action-call path.
  const gate = await requireAutomationEditor(spaceId)
  if ('error' in gate) return gate

  const template = automationTemplateById(templateId)
  if (!template) return fail('That template is not available.')

  // Dedupe: adding the same template twice would create duplicate sequences. Match on the sequence name.
  const existing = await listSpaceSequences(spaceId)
  if (existing.some((s) => s.name === template.name)) {
    return fail('You already added this one. Find it in your sequences below.')
  }

  const createdBy = await getMyProfileId()

  // 1) The sequence, created OFF (audience defaults to everyone; the operator narrows it for a manual
  //    start, and it is irrelevant to a trigger enroll, which enrolls the specific member directly).
  let sequenceId: string
  try {
    const { data, error } = await table('space_drip_sequences')
      .insert([{ space_id: spaceId, name: template.name, audience: {}, enabled: false, created_by: createdBy }])
      .select(SEQ_COLS)
      .maybeSingle()
    if (error || !data) return fail('Could not add the sequence. Try again.')
    sequenceId = String(data.id)
  } catch {
    return fail('Could not add the sequence. Try again.')
  }

  // 2) The steps, in order (best-effort: the sequence already stands; the operator can add steps by hand
  //    if a step insert fails).
  // Link tokens ({{space_url}}, {{spotlight_url}}) are filled once, here, with this Space's real pages.
  let links: { space_url: string | null; spotlight_url: string | null } = { space_url: null, spotlight_url: null }
  if (template.steps.some((s) => s.body.includes('{{'))) {
    const { getSpaceById } = await import('@/lib/spaces/store')
    const { SITE_URL } = await import('@/lib/site')
    const space = await getSpaceById(spaceId)
    if (space) links = { space_url: `${SITE_URL}/spaces/${space.slug}`, spotlight_url: `${SITE_URL}/settings/profile/spotlight` }
  }
  const stepRows = template.steps.map((s, i) => ({
    sequence_id: sequenceId,
    space_id: spaceId,
    step_order: i + 1,
    delay_hours: normalizeDelayHours(s.delayHours),
    subject: normalizeSubject(s.subject),
    body: normalizeBody(fillTemplateLinks(s.body, links)),
  }))
  if (stepRows.length > 0) {
    try {
      await table('space_drip_steps').insert(stepRows).then(() => undefined)
    } catch {
      /* best-effort */
    }
  }

  // 3) For a triggered template, the auto-enroll rule (ENABLED, pointing at this sequence). Written
  //    directly because validateRule would reject a sequence-pointer rule (no subject/body). Best-effort:
  //    without it the sequence still works as a manual-start sequence.
  if (template.triggerEvent) {
    try {
      await table('space_automation_rules')
        .insert([
          {
            space_id: spaceId,
            name: template.name,
            trigger_event: template.triggerEvent,
            action_type: 'email_audience',
            action_config: { sequenceId },
            enabled: true,
            created_by: createdBy,
          },
        ])
        .then(() => undefined)
    } catch {
      /* best-effort */
    }
  }

  return ok({ sequenceId })
}

/** Delete a sequence (its steps cascade via the FK). Gated on canEditProfile AND the sequence belonging
 *  to the Space. Fail-closed. */
export async function deleteSpaceSequence(spaceId: string, id: string): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  // Also remove any auto-enroll RULE that points at this sequence. A triggered template (ADR-797)
  // instantiates a paired space_automation_rules row with action_config.sequenceId; the sequence's FK
  // cascade only reaches its steps, not that rule, so without this the rule orphans on delete and a
  // re-added template would leave a SECOND enabled member.joined rule. Best-effort + space-scoped; an
  // orphan rule is inert anyway (it enrolls nobody once its sequence is gone).
  try {
    await table('space_automation_rules')
      .delete()
      .eq('space_id', spaceId)
      .eq('action_config->>sequenceId', id)
  } catch {
    /* best-effort: an orphaned rule points at a now-deleted sequence, so it can never enroll anyone */
  }
  try {
    const { error } = await table('space_drip_sequences')
      .delete()
      .eq('id', id)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error) return fail('Could not delete the sequence. Try again.')
  } catch {
    return fail('Could not delete the sequence. Try again.')
  }
  return ok()
}

// ── FREQUENCY'S FLOWS (LIVE-3182): every email flow on the root Space, in one read-only list ─────────
// The owner asked to see every email Frequency sends from one place. On the root Space's Automation page
// (staff only, gated in automation-body.tsx) this lists the platform campaigns, the root drip sequences,
// the lifecycle emails, the root rules and the subscriber nurture, each with who it is for, when it fires,
// a live status, the last send and the sends in the last 7 days. Nothing here writes.
//
// SEND TRUTH, per kind: a campaign counts email_events rows tagged with its campaign_id (event_type 'sent',
// lib/email-studio/analytics.ts), never its own status. A lifecycle email counts lifecycle_send_log rows by
// kind (written only while LIFECYCLE_CAP_ENABLED is on, except the personal welcome). A drip or nurture sequence reads its enrollments'
// last_sent_at, so its 7 day number counts people sent to, one per person. Root rules keep no send log.
// Every read is FAIL-SAFE: a failed read shows as no data for that flow, never an error page.

export type FlowStatus = 'on' | 'weak' | 'off' | 'broken'
export type FlowGroup = 'campaign' | 'drip' | 'lifecycle' | 'rule' | 'nurture'

export interface PlatformFlow {
  key: string
  group: FlowGroup
  name: string
  /** Who it is for, in plain words. */
  audience: string
  /** When it fires, in plain words (Pacific time). */
  fires: string
  status: FlowStatus
  /** A short reason beside the status, or null. */
  note: string | null
  lastSentAt: string | null
  /** Sends in the last 7 days. Null when the flow keeps no send log. */
  sent7d: number | null
  /** Where to edit it, or null when it lives in code. */
  editHref: string | null
}

/** The status rule. Broken beats everything; a switched-off or draft flow is Off; an active flow is On when
 *  it sent in the last 30 days or has a send scheduled ahead, and Weak when it did neither. A flow with no
 *  send log (sent30d null) reads On while active, because nothing more can be known. PURE. */
export function flowStatus(input: {
  active: boolean
  broken?: boolean
  sent30d: number | null
  scheduled?: boolean
}): FlowStatus {
  if (input.broken) return 'broken'
  if (!input.active) return 'off'
  if (input.sent30d === null) return 'on'
  return input.sent30d > 0 || input.scheduled ? 'on' : 'weak'
}

function hoursLabel(hours: number): string {
  if (hours < 48 && hours % 24 !== 0) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

/** A sequence's steps as offsets from the start: [1, 71, 96] hours reads "+1h, +3d, +7d". Delays are
 *  relative to the step before, as space_drip_steps and nurture_steps store them. PURE. */
function stepCadence(delayHours: number[]): string {
  if (delayHours.length === 0) return 'No steps yet'
  let total = 0
  return delayHours
    .map((h) => {
      total += Math.max(0, Math.round(Number(h) || 0))
      return total === 0 ? 'Right away' : `+${hoursLabel(total)}`
    })
    .join(', ')
}

function pacific(iso: string): string {
  const d = new Date(iso)
  if (!Number.isFinite(d.getTime())) return ''
  return d.toLocaleString('en-US', {
    timeZone: HOME_TZ,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function rowsOf(q: Query): Promise<Row[] | null> {
  return new Promise((resolve) => {
    q.then(({ data, error }) => resolve(error || !data ? null : data), () => resolve(null))
  })
}

const DAY = 86_400_000
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const latest = (a: string | null, b: string | null): string | null => (!a ? b : !b ? a : a > b ? a : b)

/** PostgREST hands back at most 1,000 rows a request (supabase/config.toml max_rows), so a plain .limit(5000)
 *  silently stops at 1,000. Every log read below pages, ordered by id so a page boundary neither skips nor
 *  repeats a row, up to MAX_PAGES (past that the numbers are a floor, which a staff list can live with). */
const PAGE = 1000
const MAX_PAGES = 50
/** How many keys one .in() carries (they ride in the URL). */
const IN_CHUNK = 100

/** Every row a query matches, a page at a time. FAIL-SAFE: any failed page reads null. */
async function allRows(build: () => Query): Promise<Row[] | null> {
  const out: Row[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const found = await rowsOf(build().order('id', { ascending: true }).range(page * PAGE, page * PAGE + PAGE - 1))
    if (!found) return null
    out.push(...found)
    if (found.length < PAGE) break
  }
  return out
}

type Tally = { sent7d: number | null; sent30d: number | null; lastSentAt: string | null }
const NOT_LOGGED: Tally = { sent7d: null, sent30d: null, lastSentAt: null }

/** Send counts for MANY flows at once: one paged read of the log's last 30 days for every key (grouped, not a
 *  query per flow), then the 7 and 30 day counts and the last send per key in memory. Only a key with nothing in
 *  30 days costs one more one-row read, for its older last send. FAIL-SAFE: a failed read returns null, and the
 *  caller shows that flow as having no send data. */
async function sendTally(
  name: string,
  keyCol: string,
  keys: string[],
  timeCol: string,
  where: (q: Query) => Query = (q) => q,
): Promise<Map<string, Tally> | null> {
  const out = new Map<string, Tally>()
  const unique = [...new Set(keys)]
  if (unique.length === 0) return out
  const now = Date.now()
  const since30 = new Date(now - 30 * DAY).toISOString()
  for (const k of unique) out.set(k, { sent7d: 0, sent30d: 0, lastSentAt: null })
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const chunk = unique.slice(i, i + IN_CHUNK)
    const found = await allRows(() => where(table(name).select(`id, ${keyCol}, ${timeCol}`)).in(keyCol, chunk).gte(timeCol, since30))
    if (!found) return null
    for (const r of found) {
      const t = out.get(String(r[keyCol]))
      const at = str(r[timeCol])
      if (!t || !at) continue
      t.sent30d = (t.sent30d ?? 0) + 1
      if (now - Date.parse(at) <= 7 * DAY) t.sent7d = (t.sent7d ?? 0) + 1
      t.lastSentAt = latest(t.lastSentAt, at)
    }
  }
  const silent = unique.filter((k) => !out.get(k)?.lastSentAt)
  const older = await Promise.all(
    silent.map((k) =>
      rowsOf(where(table(name).select(timeCol)).eq(keyCol, k).lt(timeCol, since30).order(timeCol, { ascending: false }).limit(1)),
    ),
  )
  silent.forEach((k, i) => {
    const t = out.get(k)
    if (t) t.lastSentAt = str(older[i]?.[0]?.[timeCol])
  })
  return out
}

const SEGMENT_LABELS = new Map<string, string>(BUILTIN_SEGMENTS.map((s) => [s.key, s.label]))
const CLOSED_CAMPAIGN = new Set(['sent', 'cancelled'])

/** Platform campaigns on the root Space (space_id root or legacy null, not a beta phase row; the same scope as
 *  listCampaigns in lib/studio/campaigns.ts): every open one, plus any sent or cancelled in the last 30 days. */
async function campaignFlows(rootSpaceId: string): Promise<PlatformFlow[]> {
  const found =
    (await rowsOf(
      table('campaigns')
        .select('id, subject, segment, status, scheduled_for, sent_at, sending_started_at, send_error, approval_status, created_at')
        .or(`space_id.is.null,space_id.eq.${rootSpaceId}`)
        .is('phase_id', null)
        .order('created_at', { ascending: false })
        .limit(200),
    )) ?? []
  const now = Date.now()
  const recent = found.filter((r) => {
    if (!CLOSED_CAMPAIGN.has(String(r.status))) return true
    const at = Date.parse(str(r.sent_at) ?? str(r.created_at) ?? '')
    return Number.isFinite(at) && now - at <= 30 * DAY
  })
  // A one-shot draft has sent nothing, so only the rest are counted, all in one grouped read.
  const counted = recent.filter((r) => r.status !== 'draft' || isQuietSegment(String(r.segment ?? ''))).map((r) => String(r.id))
  const tallies = await sendTally('email_events', 'campaign_id', counted, 'created_at', (q) => q.eq('event_type', 'sent'))
  const quietOn = quietReengageEnabled()
  return recent.map((r): PlatformFlow => {
    const id = String(r.id)
    const status = String(r.status ?? 'draft')
    const segment = String(r.segment ?? '')
    const scheduledFor = str(r.scheduled_for)
    const sentAt = str(r.sent_at)
    const sendError = str(r.send_error)
    const quiet = isQuietSegment(segment)
    const approved = r.approval_status === 'approved' || r.approval_status === 'scheduled'
    const tally = status === 'draft' && !quiet ? { sent7d: 0, sent30d: 0, lastSentAt: null } : tallies?.get(id) ?? NOT_LOGGED
    const future = !!scheduledFor && Date.parse(scheduledFor) > now
    const overdue = status === 'scheduled' && !!scheduledFor && now - Date.parse(scheduledFor) > 60 * 60_000
    const stuck = status === 'sending' && isSendingLeaseStale(str(r.sending_started_at), now)
    // An evergreen quiet campaign sends only through the quiet-reengage cron, which is dark while its switch is off.
    const switchedOff = quiet && !quietOn
    const active = quiet
      ? quietOn && approved && !['paused', 'cancelled', 'sent'].includes(status)
      : status === 'scheduled' || status === 'sending' || status === 'sent'
    const broken = status === 'failed' || overdue || stuck || (!!sendError && status !== 'sent')
    // A one-shot campaign that went out in the last 30 days sent, even when its events predate the campaign_id tag.
    const sentRecently = !quiet && status === 'sent' && !!sentAt && now - Date.parse(sentAt) <= 30 * DAY
    const fires = quiet
      ? `Daily, to members quiet ${QUIET_SEGMENT_DAYS[segment as keyof typeof QUIET_SEGMENT_DAYS]} days`
      : status === 'sent'
        ? `Sent ${pacific(sentAt ?? str(r.created_at) ?? '')}`.trim()
        : scheduledFor
          ? pacific(scheduledFor)
          : 'Not scheduled'
    const note = broken
      ? sendError ?? (stuck ? 'Stuck sending' : overdue ? 'Its send time passed and it has not sent' : 'The send failed')
      : status === 'draft'
        ? 'Draft, will not send'
        : status === 'paused' || status === 'cancelled'
          ? `${status === 'paused' ? 'Paused' : 'Cancelled'}, will not send`
          : switchedOff
            ? 'Switched off (QUIET_REENGAGE_ENABLED)'
            : quiet && !approved
              ? 'Not approved, will not send'
              : tallies === null
                ? 'Send log could not be read'
                : null
    return {
      key: `campaign:${id}`,
      group: 'campaign',
      name: String(r.subject ?? '') || 'Untitled campaign',
      audience: SEGMENT_LABELS.get(segment) ?? (segment || 'Not set'),
      fires,
      status: flowStatus({ active, broken, sent30d: sentRecently ? Math.max(1, tally.sent30d ?? 0) : tally.sent30d, scheduled: future }),
      note,
      lastSentAt: latest(tally.lastSentAt, sentAt),
      sent7d: tally.sent7d,
      editHref: `/admin/crm/marketing?open=${encodeURIComponent(id)}`,
    }
  })
}

/** EMAIL-181 (D6): one sequence's enrollments (status and current step only, no addresses), for the builder's
 *  "people in it" and "waiting for this email". Filters space_id and sequence_id. The page that calls it is gated
 *  on managing the Space. FAIL-SAFE to null. */
export async function listSequencePositions(spaceId: string, sequenceId: string): Promise<{ status: string | null; current_step: number | null }[] | null> {
  if (!spaceId || !sequenceId) return null
  const found = await allRows(() => table('space_drip_enrollments').select('id, status, current_step').eq('space_id', spaceId).eq('sequence_id', sequenceId))
  return found ? found.map((r) => ({ status: str(r.status), current_step: typeof r.current_step === 'number' ? r.current_step : null })) : null
}

/** EMAIL-188 (D6c): each email step of one sequence with how many people it went to, clicked and replied
 *  (lib/spaces/sequence-step-stats.ts says where each number comes from). Space-scoped reads; null when the
 *  enrollments cannot be read, so the page shows no numbers rather than zeros. */
export async function listSequenceStepStats(spaceId: string, sequence: SpaceDripSequence): Promise<Record<string, StepStat> | null> {
  if (!spaceId || !sequence?.id) return null
  const found = await allRows(() =>
    table('space_drip_enrollments').select('id, status, current_step, context, conversation_id, created_at').eq('space_id', spaceId).eq('sequence_id', sequence.id),
  )
  if (!found) return null
  const enrollments: StatsEnrollment[] = found.map((r) => ({
    id: String(r.id),
    status: str(r.status),
    current_step: typeof r.current_step === 'number' ? r.current_step : null,
    context: r.context,
    conversation_id: str(r.conversation_id),
    created_at: str(r.created_at),
  }))
  const convIds = [...new Set(enrollments.map((e) => e.conversation_id).filter((x): x is string => !!x))]
  const replies: { conversationId: string; at: string }[] = []
  for (let i = 0; i < convIds.length; i += IN_CHUNK) {
    const rows = await rowsOf(
      table('comms_messages').select('conversation_id, occurred_at, created_at').in('conversation_id', convIds.slice(i, i + IN_CHUNK)).eq('direction', 'inbound').limit(PAGE),
    )
    for (const r of rows ?? []) {
      const at = str(r.occurred_at) ?? str(r.created_at)
      if (at) replies.push({ conversationId: String(r.conversation_id), at })
    }
  }
  const clicks: { enrollmentId: string; stepOrder: number; linkCreatedAt: string | null; at: string }[] = []
  if (sequence.mode === 'personal') {
    const ids = new Set(enrollments.map((e) => e.id))
    const codes = (await rowsOf(table('qr_codes').select('id, title, created_at').eq('source_tag', dripLinkSourceTag(sequence.id)).limit(PAGE * 5))) ?? []
    const byCode = new Map<string, { enrollmentId: string; stepOrder: number; createdAt: string | null }>()
    for (const c of codes) {
      const t = parseDripLinkTitle(str(c.title))
      if (t && ids.has(t.enrollmentId)) byCode.set(String(c.id), { enrollmentId: t.enrollmentId, stepOrder: t.stepOrder, createdAt: str(c.created_at) })
    }
    const codeIds = [...byCode.keys()]
    for (let i = 0; i < codeIds.length; i += IN_CHUNK) {
      const scans = await rowsOf(table('qr_scans').select('qr_code_id, scanned_at').in('qr_code_id', codeIds.slice(i, i + IN_CHUNK)).limit(PAGE))
      for (const sc of scans ?? []) {
        const hit = byCode.get(String(sc.qr_code_id))
        const at = str(sc.scanned_at)
        if (hit && at) clicks.push({ enrollmentId: hit.enrollmentId, stepOrder: hit.stepOrder, linkCreatedAt: hit.createdAt, at })
      }
    }
  }
  return sequenceStepStats({
    steps: sequence.steps.map((s) => ({ id: s.id, stepOrder: s.order, kind: s.kind ?? null })),
    personal: sequence.mode === 'personal',
    enrollments,
    replies,
    clicks,
  })
}

/** The root Space's own drip sequences, from the list the page already read, plus their enrollments (one paged
 *  read for the whole Space, grouped by sequence in memory). */
async function dripFlows(
  spaceId: string,
  slug: string,
  sequences: SpaceDripSequence[],
  held: HeldDripEmail[],
  segments: { id: string; name: string }[],
): Promise<PlatformFlow[]> {
  if (sequences.length === 0) return []
  const found =
    (await allRows(() =>
      table('space_drip_enrollments').select('id, sequence_id, status, last_sent_at, next_run_at, sending_started_at').eq('space_id', spaceId),
    ))
  const now = Date.now()
  return sequences.map((seq): PlatformFlow => {
    const mine = (found ?? []).filter((r) => String(r.sequence_id) === seq.id)
    const live = mine.filter((r) => r.status === 'enrolled' || r.status === 'sending')
    const sentAts = mine.map((r) => str(r.last_sent_at)).filter((v): v is string => !!v)
    const within = (days: number) => sentAts.filter((at) => now - Date.parse(at) <= days * DAY).length
    const heldCount = held.filter((h) => h.sequenceId === seq.id).length
    const stuck = mine.filter((r) => r.status === 'sending' && isSendingLeaseStale(str(r.sending_started_at), now)).length
    const scheduled = live.some((r) => Date.parse(String(r.next_run_at ?? '')) > now)
    const steps = seq.steps.filter((s) => s.enabled !== false)
    const audience =
      seq.mode === 'personal'
        ? 'People you enroll from Deals'
        : seq.audience.segmentId
          ? `Segment: ${segments.find((s) => s.id === seq.audience.segmentId)?.name ?? 'saved segment'}`
          : seq.audience.tag
            ? `Contacts tagged ${seq.audience.tag}`
            : 'Everyone in the contact list'
    const note =
      found === null
        ? 'Enrollments could not be read'
        : heldCount > 0
          ? `${heldCount} held by the email check`
          : stuck > 0
            ? `${stuck} stuck sending`
            : `${live.length} enrolled`
    return {
      key: `drip:${seq.id}`,
      group: 'drip',
      name: seq.name || 'Untitled sequence',
      audience,
      fires: stepCadence(steps.map((s) => s.delayHours)),
      status: flowStatus({
        active: seq.enabled,
        broken: heldCount > 0 || stuck > 0,
        sent30d: found === null ? null : within(30),
        scheduled,
      }),
      note,
      lastSentAt: sentAts.reduce<string | null>((a, b) => latest(a, b), null),
      sent7d: found === null ? null : within(7),
      editHref: `/spaces/${slug}/settings/automation#drip-sequences`,
    }
  })
}

const LIFECYCLE_AUDIENCE: Record<string, string> = {
  member: 'Members',
  space_owner: 'Space owners',
  lead: 'Leads who have not finished',
  guest: 'Guests',
}

/** The registered lifecycle emails (lib/lifecycle/registry.ts) and the personal welcome, counted from
 *  lifecycle_send_log in one grouped read. Campaigns and the nurture step are listed in their own groups, so they
 *  are left out. The registered kinds are logged only while LIFECYCLE_CAP_ENABLED is on (lib/lifecycle/cap-io.ts);
 *  the personal welcome is always logged (lib/crm/welcome-io.ts), and a welcome only MARKED as sent is logged under
 *  a `profile:<id>` recipient with no email behind it, so those rows are not counted. */
async function lifecycleFlows(): Promise<PlatformFlow[]> {
  const capLogged = envFlag('LIFECYCLE_CAP_ENABLED')
  const entries = [
    ...LIFECYCLE_EMAILS.filter((e) => e.kind !== 'campaign' && e.kind !== 'nurture_step').map((e) => ({
      kind: e.kind,
      name: e.label,
      audience: LIFECYCLE_AUDIENCE[e.audience] ?? e.audience,
      fires: e.trigger,
      logged: capLogged,
    })),
    {
      kind: WELCOME_KIND,
      name: 'Personal welcome',
      audience: 'New members',
      fires: 'When staff press Send on the member roster',
      logged: true,
    },
  ]
  const loggedKinds = entries.filter((e) => e.logged).map((e) => e.kind)
  const tallies = await sendTally('lifecycle_send_log', 'kind', loggedKinds, 'sent_at', (q) => q.not('recipient', 'like', 'profile:%'))
  // A sender with its own on/off switch reads Off while the switch is off.
  const switchOff: Record<string, string> = envFlag('TODAY_DIGEST_ENABLED') ? {} : { today_digest: 'TODAY_DIGEST_ENABLED' }
  return entries.map((e): PlatformFlow => {
    const tally = e.logged ? tallies?.get(e.kind) ?? NOT_LOGGED : NOT_LOGGED
    const off = switchOff[e.kind]
    return {
      key: `lifecycle:${e.kind}`,
      group: 'lifecycle',
      name: e.name,
      audience: e.audience,
      fires: e.fires,
      status: flowStatus({ active: !off, sent30d: tally.sent30d }),
      note: off
        ? `Switched off (${off})`
        : !e.logged
          ? 'Not logged while the lifecycle cap is off'
          : tallies === null
            ? 'Send log could not be read'
            : null,
      lastSentAt: tally.lastSentAt,
      sent7d: tally.sent7d,
      editHref: null,
    }
  })
}

/** The root email rules (automation_rules, edited at /admin/marketing/automations). They keep no send log. */
async function ruleFlows(): Promise<PlatformFlow[]> {
  const found =
    (await rowsOf(
      table('automation_rules')
        .select('id, name, trigger_event, action_type, enabled')
        .eq('action_type', 'email_actor')
        .order('created_at', { ascending: false }),
    )) ?? []
  return found.map((r): PlatformFlow => ({
    key: `rule:${String(r.id)}`,
    group: 'rule',
    name: String(r.name ?? '') || 'Untitled rule',
    audience: 'The member who did it',
    fires: `When ${String(r.trigger_event ?? 'its trigger').replace(/[._]/g, ' ')} happens`,
    status: flowStatus({ active: r.enabled !== false, sent30d: null }),
    note: 'Sends are not logged for rules',
    lastSentAt: null,
    sent7d: null,
    editHref: '/admin/marketing/automations',
  }))
}

/** The subscriber nurture sequences (nurture_sequences, edited at /admin/marketing/nurture). Three reads in all:
 *  the sequences, their steps and their enrollments (paged), grouped by sequence in memory. */
async function nurtureFlows(): Promise<PlatformFlow[]> {
  const seqs = (await rowsOf(table('nurture_sequences').select('id, persona, name, enabled').order('created_at', { ascending: true }))) ?? []
  if (seqs.length === 0) return []
  const ids = seqs.map((s) => String(s.id))
  const [steps, enrollments] = await Promise.all([
    rowsOf(table('nurture_steps').select('sequence_id, step_order, delay_hours, enabled').in('sequence_id', ids).order('step_order', { ascending: true })),
    allRows(() => table('nurture_enrollments').select('id, sequence_id, status, last_sent_at, next_run_at').in('sequence_id', ids)),
  ])
  const now = Date.now()
  return seqs.map((s): PlatformFlow => {
    const id = String(s.id)
    const mine = (enrollments ?? []).filter((r) => String(r.sequence_id) === id)
    const live = mine.filter((r) => r.status === 'active')
    const sentAts = mine.map((r) => str(r.last_sent_at)).filter((v): v is string => !!v)
    const within = (days: number) => sentAts.filter((at) => now - Date.parse(at) <= days * DAY).length
    // A paused sequence's enrollments wait without moving next_run_at (lib/nurture/runner.ts), so only an enabled
    // sequence can be overdue.
    const enabled = s.enabled !== false
    const stuck = enabled ? live.filter((r) => now - Date.parse(String(r.next_run_at ?? '')) > 3 * DAY).length : 0
    const scheduled = live.some((r) => Date.parse(String(r.next_run_at ?? '')) > now)
    const delays = (steps ?? [])
      .filter((r) => String(r.sequence_id) === id && r.enabled !== false)
      .map((r) => Number(r.delay_hours ?? 0))
    const note =
      enrollments === null
        ? 'Enrollments could not be read'
        : stuck > 0
          ? `${stuck} overdue by more than 3 days`
          : mine.length === 0
            ? 'Nobody enrolled yet'
            : `${live.length} enrolled`
    return {
      key: `nurture:${id}`,
      group: 'nurture',
      name: String(s.name ?? '') || 'Untitled nurture',
      audience: `Subscribers (${String(s.persona ?? 'any')})`,
      fires: steps === null ? 'Steps could not be read' : stepCadence(delays),
      status: flowStatus({
        active: enabled,
        broken: stuck > 0,
        sent30d: enrollments === null ? null : within(30),
        scheduled,
      }),
      note,
      lastSentAt: sentAts.reduce<string | null>((a, b) => latest(a, b), null),
      sent7d: enrollments === null ? null : within(7),
      editHref: '/admin/marketing/nurture',
    }
  })
}

/** Every email flow Frequency runs, grouped campaigns, drips, lifecycle, rules, nurture. For the ROOT Space
 *  only: the caller (automation-body.tsx) renders it for staff on the root Space and passes the sequences and
 *  held emails it already read. FAIL-SAFE: a group whose read fails is empty. */
export async function listPlatformFlows(input: {
  spaceId: string
  slug: string
  sequences: SpaceDripSequence[]
  held: HeldDripEmail[]
  segments: { id: string; name: string }[]
}): Promise<PlatformFlow[]> {
  const safe = (p: Promise<PlatformFlow[]>) => p.catch(() => [] as PlatformFlow[])
  const groups = await Promise.all([
    safe(campaignFlows(input.spaceId)),
    safe(dripFlows(input.spaceId, input.slug, input.sequences, input.held, input.segments)),
    safe(lifecycleFlows()),
    safe(ruleFlows()),
    safe(nurtureFlows()),
  ])
  return groups.flat()
}

/** The weekly funnel scorecard (LIVE-3238): each funnel step counted for the last 7 days beside the 7 before,
 *  and where new people came from. For the ROOT Space only, like listPlatformFlows: the caller renders it for
 *  staff on the root Space. Reads times and channels only, never an address. FAIL-SAFE: a read that fails
 *  counts as zero, so one missing table never blanks the card. */
export async function loadFunnelScorecard(now: Date = new Date()): Promise<FunnelScorecard> {
  const since = scorecardSince(now)
  const readAll = async (q: Query): Promise<Row[]> => {
    try {
      const { data } = await q.limit(5000)
      return data ?? []
    } catch {
      return []
    }
  }
  const times = (list: Row[], col: string) => list.map((r) => r[col]).filter((v): v is string => typeof v === 'string')

  const [leads, members, rsvps, thisWeek, bookings, claimed] = await Promise.all([
    readAll(table('signup_leads').select('created_at, source, attribution').gte('created_at', since)),
    readAll(table('profiles').select('created_at').gte('created_at', since)),
    readAll(table('event_rsvps').select('created_at, profile_id, guest_email').gte('created_at', since)),
    readAll(table('lifecycle_send_log').select('sent_at').eq('kind', 'this_week').gte('sent_at', since)),
    readAll(table('space_bookings').select('created_at, status').in('service_type_id', [...WALKTHROUGH_SERVICE_IDS]).gte('created_at', since)),
    readAll(table('events').select('claimed_at').gte('claimed_at', since)),
  ])

  return buildFunnelScorecard(
    {
      // A guest RSVP also writes a lead (source event_rsvp); it is counted on its own row below, not here.
      leads: leads
        .filter((l) => l.source !== 'event_rsvp' && typeof l.created_at === 'string')
        .map((l) => {
          const channel = (l.attribution as { channel?: unknown } | null)?.channel
          return { at: l.created_at as string, channel: typeof channel === 'string' ? channel : null }
        }),
      joined: times(members, 'created_at'),
      memberRsvps: times(rsvps.filter((r) => !r.guest_email && !!r.profile_id), 'created_at'),
      guestRsvps: times(rsvps.filter((r) => !!r.guest_email), 'created_at'),
      thisWeekSent: times(thisWeek, 'sent_at'),
      walkthroughsPicked: times(bookings, 'created_at'),
      walkthroughsConfirmed: times(bookings.filter((b) => b.status === 'confirmed'), 'created_at'),
      eventsClaimed: times(claimed, 'claimed_at'),
    },
    now,
  )
}

// ── EMAIL-202: A DESIGNED SEQUENCE EMAIL (the Email app writer edits one step) ──────────────────────────────

/** One step as the Email app writer opens it. */
export interface SequenceStepDesign {
  id: string
  sequenceId: string
  subject: string
  body: string
  preheader: string
  blockJson: unknown
  kind: string
}

/** Read one step for the writer, bound to the Space. Null when it is not this Space's, or the read fails. The
 *  caller gates (the actions in lib/spaces/sequence-step-design-actions.ts check the editor first). */
export async function readSequenceStepDesign(spaceId: string, stepId: string): Promise<SequenceStepDesign | null> {
  try {
    const { data, error } = await table('space_drip_steps')
      .select('id, sequence_id, subject, body, preheader, block_json, kind')
      .eq('id', stepId)
      .eq('space_id', spaceId)
      .maybeSingle()
    if (error || !data) return null
    const r = data as Row
    return {
      id: String(r.id),
      sequenceId: String(r.sequence_id),
      subject: String(r.subject ?? ''),
      body: String(r.body ?? ''),
      preheader: String(r.preheader ?? ''),
      blockJson: r.block_json ?? null,
      kind: String(r.kind ?? 'email'),
    }
  } catch {
    return null
  }
}

/** Write a step's design, gated on canEditProfile and bound to the Space. `body` is the design's plain words, kept so
 *  the sequence list, a Personal send and a fallback all read what the design says. Fail-closed. */
export async function writeSequenceStepDesign(
  spaceId: string,
  stepId: string,
  patch: { subject?: string; preheader?: string; blockJson?: unknown; body?: string },
): Promise<ActionResult> {
  const gate = await requireSpaceEditor(spaceId)
  if ('error' in gate) return gate
  const update: Row = {}
  if (typeof patch.subject === 'string') update.subject = normalizeSubject(patch.subject)
  if (typeof patch.preheader === 'string') update.preheader = patch.preheader.trim().slice(0, 300)
  if (patch.blockJson !== undefined) update.block_json = patch.blockJson
  if (typeof patch.body === 'string' && patch.body.trim()) update.body = normalizeBody(patch.body)
  if (Object.keys(update).length === 0) return ok()
  try {
    const { data, error } = await table('space_drip_steps').update(update).eq('id', stepId).eq('space_id', spaceId).select('id').maybeSingle()
    if (error) return fail('Could not save the step. Try again.')
    if (!data) return fail('Step not found.')
  } catch {
    return fail('Could not save the step. Try again.')
  }
  return ok()
}

// EVERY EMAIL A SPACE SENT (LIVE-4975). The Emails list read only campaigns, so an owner who wrote to people one at a
// time (a contact's Message box, a reply in a thread) or through a sequence opened Sent and saw "Nothing here yet".
// This reads the two other places a send is recorded, both pinned to space_id: outbound email messages in the
// Space's conversations that are not a sequence's own thread (a campaign sent to one person also opens a thread;
// the pure core in email-list-core.ts drops those), and how many people each sequence step went to and when, from
// the enrollments (sentSteps). The Emails page that calls it is gated on managing the Space. FAIL-SAFE: no rows.
interface SentHistory {
  direct: ListDirectSend[]
  steps: Map<string, StepSends>
}

/** The Space's one-to-one sends and each sequence step's send count. */
export async function listSpaceSentHistory(spaceId: string, sequences: readonly SpaceDripSequence[]): Promise<SentHistory> {
  const empty: SentHistory = { direct: [], steps: new Map() }
  if (!spaceId) return empty
  try {
    const enrollments = await allRows(() =>
      table('space_drip_enrollments').select('id, sequence_id, status, current_step, context, conversation_id, created_at, last_sent_at').eq('space_id', spaceId),
    )
    const dripThreads = new Set((enrollments ?? []).map((e) => str(e.conversation_id)).filter((x): x is string => !!x))
    if (!enrollments) return empty // a sequence's threads cannot be told apart: no rows rather than wrong ones
    return { direct: await sentHistoryDirect(spaceId, dripThreads), steps: sentHistoryStepSends(sequences, enrollments) }
  } catch {
    return empty
  }
}

function sentHistoryStepSends(sequences: readonly SpaceDripSequence[], rows: Row[]): Map<string, StepSends> {
  const out = new Map<string, StepSends>()
  const bySeq = new Map<string, Row[]>()
  for (const r of rows) {
    const k = String(r.sequence_id)
    bySeq.set(k, [...(bySeq.get(k) ?? []), r])
  }
  for (const seq of sequences) {
    const emails = seq.steps.filter((s) => s.kind !== 'condition')
    const orders = emails.map((s) => s.order)
    const idOf = new Map(emails.map((s) => [s.order, s.id]))
    for (const r of bySeq.get(seq.id) ?? []) {
      const e: StatsEnrollment = {
        id: String(r.id),
        status: str(r.status),
        current_step: typeof r.current_step === 'number' ? r.current_step : null,
        context: r.context,
        conversation_id: str(r.conversation_id),
        created_at: str(r.created_at),
      }
      const got = sentSteps(e, orders, seq.mode === 'personal')
      const lastOrder = got.size ? Math.max(...got.keys()) : null
      for (const [order, at] of got) {
        const id = idOf.get(order)
        if (!id) continue
        const when = at ?? (order === lastOrder ? str(r.last_sent_at) : null)
        const cur = out.get(id) ?? { sent: 0, lastSentAt: null }
        cur.sent++
        if (when && (!cur.lastSentAt || when > cur.lastSentAt)) cur.lastSentAt = when
        out.set(id, cur)
      }
    }
  }
  return out
}

async function sentHistoryDirect(spaceId: string, dripThreads: Set<string>): Promise<ListDirectSend[]> {
  const convs = await allRows(() => table('comms_conversations').select('id, subject, external_email, last_outbound_at').eq('space_id', spaceId))
  if (!convs) return []
  const mine = convs.filter((c) => !!c.last_outbound_at && !dripThreads.has(String(c.id)))
  const byId = new Map(mine.map((c) => [String(c.id), c]))
  const ids = [...byId.keys()]
  const out: ListDirectSend[] = []
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const msgs = await allRows(() =>
      table('comms_messages')
        .select('id, conversation_id, occurred_at, created_at, is_internal')
        .in('conversation_id', ids.slice(i, i + IN_CHUNK))
        .eq('direction', 'outbound')
        .eq('channel', 'email'),
    )
    if (!msgs) return []
    for (const m of msgs) {
      if (m.is_internal === true) continue // a staff note, never sent
      const c = byId.get(String(m.conversation_id))
      const at = str(m.occurred_at) ?? str(m.created_at)
      if (!c || !at) continue
      out.push({ id: String(m.id), conversationId: String(c.id), subject: str(c.subject) ?? '', to: str(c.external_email), at })
    }
  }
  return out
}
