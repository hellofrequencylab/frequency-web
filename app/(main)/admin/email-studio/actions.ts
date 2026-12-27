'use server'

import { duplicateCampaign } from '@/lib/email-studio/duplicate'
import { parseTestRecipient } from '@/lib/email-studio/test-recipient'
import { APPROVALS_RESET_ON_EDIT, EDITABLE_STATUSES, EDIT_CHANGED_ERROR, EDIT_LOCKED_ERROR, editLockFor, landed } from '@/lib/email-studio/edit-lock'
import { legacySpaceLayoutWriteError, NODE_LAYOUT_WRITE_ERROR } from '@/lib/entity-blocks/legacy-write-guard'

// EMAIL STUDIO — Phase 2 server actions (the two-pane Campaign Workspace).
//
// These are the read + write seams the client workspace (components/admin/email-studio/*) calls. An email
// REUSES the unified entity-block model: a campaign's body lives in `campaigns.block_json` as an
// `EntityLayout` (kind 'email'), edited by the SAME arranger the Space page builder uses, and compiled to
// send-ready HTML by lib/email-studio (render + shell). Subject + preheader live alongside on the row.
//
// GATES (the two gates of the approval spine, lib/outbound/guard.ts):
//   • READS  — requireAdmin('admin', { staff: 'marketing', staffLevel: 'read' }); a read-only marketer or
//     any staff web_role may browse + preview.
//   • WRITES — writerGate() (a staff web_role OR the marketing capability at WRITE). Create / save / delete /
//     test-send are drafting acts, so they take the writer gate, never the approver gate. A TEST send is not
//     the real send: it delivers ONE copy to the operator's own address and touches no list.
// Never trusts the wire: every layout write is re-sanitized (sanitizeEntityLayout, kind 'email') server-side.

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import type { Database } from '@/lib/database.types'
import { getCachedUser } from '@/lib/auth'
import { requireAdmin } from '@/lib/admin/guard'
import { writerGate } from '@/lib/outbound/guard'
import {
  parseEntityLayout,
  starterRows,
  type EntityLayout,
} from '@/lib/entity-blocks/layout'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { compileEmailDoc } from '@/lib/email-studio/shell'
import { applyMergeTags } from '@/lib/email-studio/render'
import { prepareEmailLayoutWrite } from '@/lib/email-studio/layout-write'
import { parseEmailRenderLayout, type EmailRenderLayout } from '@/lib/email-studio/render-layout'
import { upgradeLayout, type NodeLayout } from '@/lib/entity-blocks/node-tree'
import { renderPathEnabled } from '@/lib/platform-flags'
import { designerVersion } from '@/lib/email-studio/designer-flag'
import type { CampaignPurpose } from '@/lib/email-studio/campaign-purpose'
import { sanitizeFromName, loadCampaignFromName, loadCampaignReplyMode, resolveCampaignFromHeader } from '@/lib/email-studio/send'
import { buildUnsubscribeUrl, buildManageEmailsUrl } from '@/lib/unsubscribe-tokens'
import { SITE_URL } from '@/lib/site'
import { MERGE_TAG_VARIABLES, MERGE_TAG_DEFAULT_FALLBACKS } from '@/lib/email-studio/types'
import { BUILTIN_SEGMENTS, TRAIT_SEGMENT_PREFIX } from '@/lib/studio/campaigns'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { log } from '@/lib/log'
import type { CampaignLearningReviewResult, CampaignLearningApplyInput } from '@/lib/email-studio/campaign-learning'

const LEARNING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const learningStrategy = (value: unknown): value is 'personal_preview' | 'host_followup' => value === 'personal_preview' || value === 'host_followup'

/** Existing Studio writer gate; evidence and proposals never authorize a send. */
export async function analyzeCampaignLearningAction(sourceId: string, targetId: string, strategy: 'personal_preview' | 'host_followup'): Promise<CampaignLearningReviewResult> {
  const gate = await writerGate()
  if (!gate.ok) return { ok: false, error: gate.error }
  if (!LEARNING_ID.test(sourceId) || !LEARNING_ID.test(targetId) || sourceId === targetId || !learningStrategy(strategy)) return { ok: false, error: 'Choose a past send, an upcoming email, and a supported approach.' }
  try {
    const { analyzeCampaignLearning } = await import('@/lib/email-studio/campaign-learning')
    return await analyzeCampaignLearning(createAdminClient(), sourceId, targetId, strategy, { callerProfileId: gate.profileId, siteUrl: SITE_URL })
  } catch {
    return { ok: false, error: 'Could not review these emails. Nothing was changed.' }
  }
}

/** Disarming an approved schedule is an approver act, even though the result is a draft. */
export async function applyCampaignLearningRevisionAction(input: CampaignLearningApplyInput): Promise<{ ok: boolean; error?: string; campaignId?: string }> {
  const { approverGate } = await import('@/lib/outbound/guard')
  const gate = await approverGate()
  if (!gate.ok) return { ok: false, error: gate.error }
  if (!input || input.reviewed !== true || !LEARNING_ID.test(input.sourceCampaignId) || !LEARNING_ID.test(input.targetCampaignId) || !learningStrategy(input.strategy) || !/^[a-f0-9]{64}$/.test(input.expectedFingerprint) || !/^[a-f0-9]{64}$/.test(input.expectedProposalFingerprint)) return { ok: false, error: 'Review the current proposal before applying it.' }
  try {
    const { applyCampaignLearningRevision } = await import('@/lib/email-studio/campaign-learning')
    const result = await applyCampaignLearningRevision(createAdminClient(), input, { callerProfileId: gate.profileId, siteUrl: SITE_URL })
    if (result.ok) {
      const { logAdminAction } = await import('@/lib/admin/audit')
      await logAdminAction({ actorId: gate.profileId, action: 'email.campaign.learning_revision', targetType: 'campaign', targetId: input.targetCampaignId, detail: { sourceCampaignId: input.sourceCampaignId, strategy: input.strategy, previousRevision: input.expectedFingerprint } })
      revalidatePath('/admin/crm/marketing')
    }
    return result
  } catch {
    return { ok: false, error: 'The revision could not be confirmed. Refresh the email before trying again.' }
  }
}

/** The console that LISTS campaigns, revalidated after every act that changes the list (create /
 *  delete / test / discard). Was /admin/beta, the Beta Command Center's Campaign tab, which is gone. */
const CAMPAIGN_CONSOLE = '/admin/crm/marketing'

/** One campaign card for the left rail. `updatedAt` sources `created_at` (the campaigns table carries no
 *  updated_at column); it drives the "created" timestamp shown on each card. */
export interface EmailCampaignCard {
  id: string
  subject: string
  status: string
  updatedAt: string
}

/**
 * One step's place + timing inside a multi-email sequence (a drip or funnel journey, via the seam in
 * `loadEmailCampaign`). `position` is 1-based, `total` the sequence length, and `timing` a plain-language
 * cadence/trigger line for the step. Nothing populates this today: the beta broadcast series was the only
 * sequence that ever did, and it retired with the Beta Command Center. The type and the context bar's
 * rendering of it are kept as the landing point for the drip / funnel link described below.
 */
export interface EmailSequenceStep {
  position: number
  total: number
  /** The name of the sequence this email belongs to, e.g. "Beta launch sequence". */
  sequenceName: string
  /** A plain-language timing/trigger line, e.g. "Target send Aug 3, 2026". Null when unset. */
  timing: string | null
}

/**
 * The orientation an editor's info bar renders above the canvas: which campaign or sequence this email
 * belongs to, its audience, schedule, and status, plus (when it is one step of a sequence) that step. So a
 * writer always knows where they are. `kind` is 'sequence' for a step in a journey, 'broadcast' for a
 * one-off send.
 */
export interface EmailEditorContext {
  kind: 'broadcast' | 'sequence'
  /** The container's display name: the sequence name for a step, else the campaign subject. */
  campaignName: string
  /** The lifecycle status (`campaigns.status`): draft / scheduled / sending / sent / paused / cancelled. */
  status: string
  /** The approval status (`campaigns.approval_status`), surfaced for spine-gated sends. */
  approvalStatus: string
  /** A plain-language audience label resolved from the stored segment. */
  audience: string
  /** A plain-language schedule line (e.g. "Scheduled for August 3, 2026" or "Not scheduled"). */
  schedule: string
  /** The step context when this email is part of a sequence; null for a standalone broadcast. */
  step: EmailSequenceStep | null
}

/** The loaded email a card opens into the editor: the block layout plus subject + preheader + the editor
 *  context (campaign/sequence orientation) the info bar renders. */
export interface LoadedEmailCampaign {
  id: string
  subject: string
  preheader: string
  /** The friendly From display NAME (envelope address is always the verified domain). Empty / omitted =
   *  the platform default. Optional so surfaces that do not offer a per-send name (per-Space, CRM 1:1) can
   *  omit it; the admin Email Studio populates it. */
  fromName?: string
  /** How replies are handled: `broadcast` (no-reply mass mail) or `conversation` (a reply-able ticket).
   *  Defaults to `broadcast`; a 1:1 member message defaults to `conversation`. Omitted where the surface
   *  offers no toggle. */
  replyMode?: 'broadcast' | 'conversation'
  /** What this email is: a promotion (`marketing`, needs marketing permission) or a member newsletter. Kept
   *  apart from the audience. Absent = the audience decides, as before. */
  purpose?: CampaignPurpose
  layout: EntityLayout
  /** The campaign as a node document, present only while render_path_email is on. The canvas editor runs on it. */
  nodeLayout?: NodeLayout
  context: EmailEditorContext
  /** The stored audience key (`campaigns.segment`), so the send rail opens on the audience the draft was saved with
   *  instead of the first option (LIVE-3054). */
  segment?: string
  /** EMAIL-174: 'v3' opens the redesigned designer (EMAIL_DESIGNER_V3_ENABLED). Absent keeps the canvas editor. */
  designer?: 'v3'
  /** The sender name when a door cannot change it (a Space sends as its own name). */
  fromFixed?: string
}

/** A plain-language audience label from a stored `campaigns.segment` key: a built-in audience keeps its
 *  catalog label, a trait segment (`seg:<slug>`) reads as "Segment: <slug>", an empty key reads as unset. */
function audienceLabel(segment: string | null): string {
  const key = (segment ?? '').trim()
  if (!key) return 'No audience set'
  const builtin = BUILTIN_SEGMENTS.find((b) => b.key === key)
  if (builtin) return builtin.label
  if (key.startsWith(TRAIT_SEGMENT_PREFIX)) return `Segment: ${key.slice(TRAIT_SEGMENT_PREFIX.length)}`
  return key
}

/** A short human date (e.g. "August 3, 2026") for a schedule/timing line, or null when unparseable. */
function longDate(iso: string | null): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

/** A plain-language schedule line for the info bar, framed by lifecycle status. */
function scheduleLabel(scheduledFor: string | null, status: string): string {
  const when = longDate(scheduledFor)
  if (status === 'sent') return when ? `Sent ${when}` : 'Sent'
  if (when) return `Scheduled for ${when}`
  return 'Not scheduled'
}

/** A fresh EMAIL layout (kind 'email'). The `campaign` shape is the full `basic` starter (heading + text +
 *  call-to-action button) a marketing broadcast is born with. The `message` shape is the lean `minimal`
 *  content box (a heading + a paragraph, no CTA) the CRM 1:1 member composer opens with — the branded
 *  Frequency header and the CAN-SPAM footer come from the email shell at compile/preview time, so this
 *  body stays a clean "standard template: simple header, content box, footer" without a stray button. */
function starterEmailLayout(template: EmailDraftTemplate = 'campaign'): EntityLayout {
  return { rows: starterRows('email', template === 'message' ? 'minimal' : 'basic') }
}

/** The row shape the pristine-draft check reads. */
interface DraftPristineRow {
  subject: string | null
  preheader: string | null
  body: string | null
  sent_at: string | null
  test_sent_at: string | null
  scheduled_for: string | null
  phase_id: string | null
  recipient_count: number | null
  block_json: unknown
}

const PRISTINE_COLS = 'subject, preheader, body, sent_at, test_sent_at, scheduled_for, phase_id, recipient_count, block_json'

/** Is this draft still untouched? No subject/preheader/body, no authored block content (the starter
 *  scaffold has row slots but no `content` map), no send / test / schedule / recipients, and not part of
 *  a sequence. Such a row is safe to reuse or silently discard, and should never clutter a list. */
function isPristineDraft(row: DraftPristineRow): boolean {
  // Native placements keep content on each node, not in the legacy sibling map.
  // Inspect the raw marker before any projection can erase authored bench/hidden work.
  if (legacySpaceLayoutWriteError(row.block_json, null)) return false
  const empty = !(row.subject ?? '').trim() && !(row.preheader ?? '').trim() && !(row.body ?? '').trim()
  const content =
    row.block_json && typeof row.block_json === 'object'
      ? (row.block_json as { content?: Record<string, unknown> }).content
      : undefined
  const hasAuthoredContent = !!content && Object.keys(content).length > 0
  return (
    empty &&
    !hasAuthoredContent &&
    !row.sent_at &&
    !row.test_sent_at &&
    !row.scheduled_for &&
    !row.phase_id &&
    !(row.recipient_count && row.recipient_count > 0)
  )
}

/** Read + parse a campaign's stored block_json into an EntityLayout, falling back to the basic starter when
 *  the row has never been arranged (or the blob is unusable). Fail-safe + total. */
function layoutFromBlockJson(blockJson: unknown): EntityLayout {
  const parsed = parseEntityLayout(blockJson)
  return parsed ?? starterEmailLayout()
}

/** The example merge values used to fill a PREVIEW / TEST send so `{{ contact.first_name }}` reads naturally
 *  instead of showing the raw token. */
function exampleMergeVars(): Record<string, string> {
  return Object.fromEntries(MERGE_TAG_VARIABLES.map((v) => [v.token, v.example]))
}

/**
 * List recent campaigns for the workspace left rail (id, subject, status, created time). Read-gated. Newest
 * first, capped so the rail stays light.
 */
export async function listEmailCampaigns(): Promise<EmailCampaignCard[]> {
  await requireAdmin('admin', { staff: 'marketing', staffLevel: 'read' })
  const db = createAdminClient()
  const { data, error } = await db
    .from('campaigns')
    .select('id, subject, status, created_at')
    .order('created_at', { ascending: false })
    .limit(50)
  if (error || !data) return []
  return data.map((row) => ({
    id: row.id,
    subject: row.subject ?? '',
    status: row.status ?? 'draft',
    updatedAt: row.created_at,
  }))
}

/** Which starter body a new draft is born with. `campaign` (default) = the full marketing starter; `message`
 *  = the lean content box the CRM 1:1 member composer uses (header + footer come from the shell). */
export type EmailDraftTemplate = 'campaign' | 'message'

/**
 * Create a new email DRAFT: a campaigns row seeded with the chosen email starter layout in block_json, an
 * empty subject/body, and status 'draft'. Writer-gated. Returns the new id (the workspace selects it).
 */
export async function createEmailDraft(
  template: EmailDraftTemplate = 'campaign',
): Promise<ActionResult<{ id: string }>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)

  const layout = starterEmailLayout(template)
  // A 1:1 member message is born ticketed (reply-able conversation, ADR-812); a campaign stays broadcast
  // by default and the composer toggle can flip it. reply_mode is an additive column absent from the
  // generated types, so it rides a cast (mirrors from_name).
  const replyMode: 'broadcast' | 'conversation' = template === 'message' ? 'conversation' : 'broadcast'
  const db = createAdminClient()

  // Reuse the caller's own pristine empty draft instead of minting another. Opening a composer (or
  // clicking New) repeatedly must never litter the list with blank drafts, so at most ONE untouched
  // draft ever exists per operator. We reset its starter layout to the requested template and return it.
  const { data: candidates } = await db
    .from('campaigns')
    .select(`id, ${PRISTINE_COLS}`)
    .eq('created_by', gate.profileId)
    .eq('status', 'draft')
    .order('created_at', { ascending: false })
    .limit(10)
  const reusable = ((candidates ?? []) as ({ id: string } & DraftPristineRow)[]).find(isPristineDraft)
  if (reusable) {
    await db
      .from('campaigns')
      .update({ block_json: layout as unknown as never, reply_mode: replyMode } as unknown as Database['public']['Tables']['campaigns']['Update'])
      .eq('id', reusable.id)
      .eq('status', 'draft')
      .eq('created_by', gate.profileId)
    revalidatePath(CAMPAIGN_CONSOLE)
    return ok({ id: reusable.id })
  }

  const { data, error } = await db
    .from('campaigns')
    .insert({
      // block_json is the source of truth for the body; `body` is a NOT NULL legacy column, seeded empty.
      block_json: layout as unknown as never,
      body: '',
      subject: '',
      preheader: '',
      status: 'draft',
      created_by: gate.profileId,
      reply_mode: replyMode,
    } as unknown as Database['public']['Tables']['campaigns']['Insert'])
    .select('id')
    .single()
  if (error || !data) return fail('Could not create a new email. Try again.')

  revalidatePath(CAMPAIGN_CONSOLE)
  return ok({ id: data.id })
}

/**
 * Duplicate an email: a new DRAFT with the same subject (prefixed "Copy of"), preheader, blocks, From name and
 * reply mode, owned by the caller. Writer-gated. Any campaign can be copied, sent ones included, since the copy
 * carries none of the send history (see lib/email-studio/duplicate).
 */
export async function duplicateEmailCampaign(id: string): Promise<ActionResult<{ id: string }>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)

  const db = createAdminClient()
  const { data, error } = await db.from('campaigns').select('subject, preheader, block_json').eq('id', id).maybeSingle()
  if (error || !data) return fail('That email no longer exists.')

  const payload = duplicateCampaign(
    {
      subject: data.subject,
      preheader: data.preheader,
      block_json: data.block_json,
      fromName: await loadCampaignFromName(id),
      replyMode: await loadCampaignReplyMode(id),
    },
    gate.profileId,
  )
  const { data: made, error: insertError } = await db
    .from('campaigns')
    .insert(payload as unknown as Database['public']['Tables']['campaigns']['Insert'])
    .select('id')
    .single()
  if (insertError || !made) return fail('Could not copy this email. Try again.')

  revalidatePath(CAMPAIGN_CONSOLE)
  return ok({ id: made.id })
}

/**
 * Load one campaign into the editor: subject + preheader off the row, and the block layout parsed from
 * block_json (basic starter when unset). Read-gated, and owner-scoped for DRAFTS (created_by = the caller)
 * so an operator only ever opens their own draft — matching discardDraftIfEmpty. A non-draft (sent /
 * scheduled) campaign stays shared: any marketer can still load it. Returns null when the row is gone.
 */
export async function loadEmailCampaign(id: string): Promise<LoadedEmailCampaign | null> {
  const { profileId } = await requireAdmin('admin', { staff: 'marketing', staffLevel: 'read' })
  const db = createAdminClient()
  const { data, error } = await db
    .from('campaigns')
    .select('id, subject, preheader, block_json, status, approval_status, segment, scheduled_for, phase_id')
    .eq('id', id)
    // Owner-scope drafts, but leave shared sent/scheduled campaigns loadable by anyone.
    .or(`created_by.eq.${profileId},status.neq.draft`)
    .maybeSingle()
  if (error || !data) return null

  const subject = data.subject ?? ''
  const status = data.status ?? 'draft'

  // The friendly From name lives on its own additive column, read fail-safe (null pre-migration → default).
  const fromName = (await loadCampaignFromName(id)) ?? ''
  // Reply mode rides its own additive column, read fail-safe (→ 'broadcast' pre-migration).
  const replyMode = await loadCampaignReplyMode(id)
  // Purpose is imported where it is used, so the draft actions above never load it.
  const purpose = (await (await import('@/lib/email-studio/campaign-purpose')).loadCampaignPurpose(db, id)) ?? undefined

  const layout = layoutFromBlockJson(data.block_json)
  // Behind render_path_email the canvas edits a node document: a stored one as it is, a legacy one upgraded
  // (nothing is written until the first edit saves it).
  const nodeLayout = (await renderPathEnabled('email')) ? (upgradeLayout(data.block_json) ?? upgradeLayout(layout)) : null

  return {
    id: data.id,
    subject,
    preheader: data.preheader ?? '',
    ...(data.segment ? { segment: data.segment } : {}),
    fromName,
    replyMode,
    purpose,
    layout,
    ...(nodeLayout ? { nodeLayout } : {}),
    ...(designerVersion() ? { designer: designerVersion() } : {}),
    // STEP CONTEXT is `null` and `kind` is always 'broadcast' today, so every email in the Studio reads
    // as a standalone send. The one sequence that ever populated it was the beta launch series, ordered
    // off `campaigns.phase_id`, and it went away with the Beta Command Center.
    //
    // SEAM — drip / funnel steps: a multi-email drip (`nurture_*` root, `space_drip_*` Space) or a funnel
    // (`funnel_stages`) also has a `step_order` + `delay_hours` cadence, but a `campaigns` row is not yet
    // linked to a drip/funnel step by a foreign key (the P2 plan calls out the `campaigns`<->`funnel_stages`
    // link as the wiring to add). When that link lands, resolve an EmailSequenceStep here with `timing`
    // built from `delay_hours` (e.g. "sends 2 days after the previous email") and flip `kind` to
    // 'sequence' + `campaignName` to the sequence name. The info bar already renders any
    // EmailSequenceStep, so no UI change is needed then.
    context: {
      kind: 'broadcast',
      campaignName: subject.trim() || 'Untitled campaign',
      status,
      approvalStatus: data.approval_status ?? 'draft',
      audience: audienceLabel(data.segment),
      schedule: scheduleLabel(data.scheduled_for, status),
      step: null,
    },
  }
}

/**
 * Persist a campaign's block layout and/or subject/preheader. This is the arranger's injected `save` (the
 * debounce lives in the shared store) AND the compose fields' save. Writer-gated; the layout is re-sanitized
 * (kind 'email') server-side, never trusted from the wire. When the layout changes it also refreshes the
 * cached compiled_html so a later send / preview has send-ready HTML on hand. Returns `{ error? }` (the shape
 * the store's debounced flush expects).
 *
 * NO revalidation here (deliberate): this is the DEBOUNCED autosave, fired on every keystroke burst while the
 * composer is open. A revalidatePath / refresh in a Server Action makes Next re-render the CURRENT route and
 * commit it as a seeded navigation (see next/dist/docs server-actions: "A single response carries data and
 * UI"). Under the CRM Marketing popup that seeded navigation re-rendered the composing route mid-typing, which
 * tore focus out of the subject/body field and could close the popup. The card lists that show a subject /
 * status keep themselves in sync optimistically (the workspaces' onSubjectChange) and reload fresh on the next
 * navigation, so autosave never needs to revalidate a path. Lifecycle acts that DO change the list (create /
 * delete / test / send) still revalidate in their own actions.
 */
export async function saveEmailCampaign(
  id: string,
  patch: {
    layout?: BuilderLayout | EntityLayout | NodeLayout
    subject?: string
    preheader?: string
    fromName?: string
    replyMode?: 'broadcast' | 'conversation'
    purpose?: CampaignPurpose
  },
): Promise<{ error?: string; unscheduled?: boolean }> {
  const gate = await writerGate()
  if (!gate.ok) return { error: gate.error }

  const db = createAdminClient()

  // EMAIL-081: an approver's Schedule covers the email as it stood. Any edit to a scheduled email puts it back
  // to draft (no send time, approval reset) BEFORE the edit lands, so the cron can never send content nobody
  // re-approved. An email that is already going out (or went out) is locked: duplicate it to change it.
  const { data: lifecycle, error: lifecycleError } = await db
    .from('campaigns')
    .select('status, approval_status, recipient_count')
    .eq('id', id)
    .maybeSingle()
  if (lifecycleError) return { error: 'Could not read your email. Try again.' }
  const lock = editLockFor(lifecycle as { status?: string | null; recipient_count?: number | null } | null)
  if (lock === 'locked') return { error: EDIT_LOCKED_ERROR }
  let unscheduled = false
  if (lock === 'disarm') {
    const approval = String((lifecycle as { approval_status?: string | null } | null)?.approval_status ?? 'draft')
    const disarm: Record<string, unknown> = { status: 'draft', scheduled_for: null }
    if (APPROVALS_RESET_ON_EDIT.has(approval)) disarm.approval_status = 'draft'
    const { data: disarmed, error: disarmError } = await db
      .from('campaigns')
      .update(disarm as unknown as Database['public']['Tables']['campaigns']['Update'])
      .eq('id', id)
      .eq('status', 'scheduled')
      .select('id')
    if (disarmError) return { error: 'Could not take this email off the schedule, so the edit was not saved. Try again.' }
    // The send cron claimed it between our read and this write: it is going out now, so the edit must not land.
    if (!disarmed || (disarmed as unknown[]).length === 0) return { error: EDIT_LOCKED_ERROR }
    log.info('email_studio.unscheduled_on_edit', { campaignId: id, approval })
    unscheduled = true
  }

  let prepared: EmailRenderLayout | null = null
  if (patch.layout) {
    const { data: stored, error: readError } = await db.from('campaigns').select('block_json').eq('id', id).maybeSingle()
    if (readError || !stored) return { error: 'Could not read the saved email design.' }
    const write = await prepareEmailLayoutWrite(patch.layout, stored.block_json, starterEmailLayout)
    if ('error' in write) return { error: NODE_LAYOUT_WRITE_ERROR }
    prepared = write.layout
  }
  const update: Database['public']['Tables']['campaigns']['Update'] = {}

  if (typeof patch.subject === 'string') update.subject = patch.subject.slice(0, 300)
  if (typeof patch.preheader === 'string') update.preheader = patch.preheader.slice(0, 300)

  // The friendly From NAME persists on its own additive column via a BEST-EFFORT write: the column is new and
  // may not exist pre-migration, so failing here must never block the subject / preheader / layout save (nor
  // the fromName-only autosave). Sanitized so a stored name can never break the From header; blank clears it.
  // 2026-09-05 (scan2 L5-11): "best-effort" is retired. Both columns have shipped (migrations
  // 20261166000000_campaign_from_name and 20261210000000_conversations_spine), so a refused write here is a
  // real failure the editor must hear about, not a pre-migration blank. Every write below reads its
  // { error } and the FIRST refusal is returned, so the operator never keeps typing against a From name or
  // reply mode that did not land. A patch that carries only one field still gets its own answer.
  if (typeof patch.fromName === 'string') {
    const clean = sanitizeFromName(patch.fromName)
    const { data, error } = await db
      .from('campaigns')
      .update({ from_name: clean || null } as unknown as Database['public']['Tables']['campaigns']['Update'])
      .eq('id', id)
      .in('status', EDITABLE_STATUSES)
      .select('id')
    if (error) return { error: 'Could not save the From name. Try again.' }
    if (!landed(data)) return { error: EDIT_LOCKED_ERROR }
  }

  // Reply mode (Broadcast vs Conversation) rides the same additive-column, best-effort write pattern: a
  // failure here must never block the subject / preheader / layout save.
  // 2026-09-05 (scan2 L5-11): see above, the write is checked and a refusal is returned.
  if (patch.replyMode === 'broadcast' || patch.replyMode === 'conversation') {
    const { data, error } = await db
      .from('campaigns')
      .update({ reply_mode: patch.replyMode } as unknown as Database['public']['Tables']['campaigns']['Update'])
      .eq('id', id)
      .in('status', EDITABLE_STATUSES)
      .select('id')
    if (error) return { error: 'Could not save the reply setting. Try again.' }
    if (!landed(data)) return { error: EDIT_LOCKED_ERROR }
  }

  // Purpose (promotion vs member newsletter) rides `audience_filter.purpose`; a refused write is returned.
  if (patch.purpose === 'marketing' || patch.purpose === 'lifecycle') {
    const { saveCampaignPurpose } = await import('@/lib/email-studio/campaign-purpose')
    if (!(await saveCampaignPurpose(db, id, patch.purpose))) return { error: 'Could not save the email type. Try again.' }
  }

  if (patch.layout) {
    // Sanitize the wire layout (kind 'email'), THEN rewrite every rich `textarea` field to allowlist inline
    // HTML (Email Studio canvas, Slice A) so a stored bold/italic/link is safe and the renderer emits exactly
    // what was stored. Plain `text` fields are untouched (escaped at render). Never trusts the wire.
    const layout = prepared ?? starterEmailLayout()
    update.block_json = layout as unknown as never
    // Refresh the cached send-ready HTML from the freshest subject/preheader (this patch, else the row).
    try {
      const { data: row } = await db
        .from('campaigns')
        .select('subject, preheader')
        .eq('id', id)
        .maybeSingle()
      const subject = typeof patch.subject === 'string' ? patch.subject : (row?.subject ?? '')
      const preheader = typeof patch.preheader === 'string' ? patch.preheader : (row?.preheader ?? '')
      const { html } = compileEmailDoc({ layout, subject, preheader })
      update.compiled_html = html
    } catch {
      // Compilation is best-effort caching; a failure never blocks the save of block_json.
    }
  }

  if (Object.keys(update).length === 0) return unscheduled ? { unscheduled } : {}

  // EMAIL-081: the write itself re-asserts an editable status, so an approver scheduling (or the cron sending)
  // between the read above and this write can never pick up content nobody reviewed.
  const { data: saved, error } = await db.from('campaigns').update(update).eq('id', id).in('status', EDITABLE_STATUSES).select('id')
  if (error) {
    log.error('email_studio.save_failed', { campaignId: id, fields: Object.keys(update), error: error.message })
    return { error: 'Could not save your email. Try again.' }
  }
  if (!landed(saved)) return { error: EDIT_CHANGED_ERROR }

  // Intentionally no revalidatePath — see the note above: revalidating from this per-keystroke autosave would
  // force a seeded navigation that remounts / refocuses the open composer.
  return unscheduled ? { unscheduled } : {}
}

/**
 * TEST send: deliver ONE copy of the campaign to the signed-in operator's own address. Writer-gated. Compiles
 * via compileEmailDoc, applies merge tags with EXAMPLE values, and queues a single email through the durable outbox.
 * Never sends to a list, never clears the approval gate; records test_sent_at so the lifecycle UI can show
 * "tested".
 */
export async function sendTestEmail(id: string, toRaw?: string): Promise<ActionResult<{ to: string }>> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)

  const target = parseTestRecipient(toRaw, (await getCachedUser())?.email ?? null)
  if (!target.ok) return fail(target.error)
  const to = target.to

  const db = createAdminClient()
  const { data, error } = await db
    .from('campaigns')
    .select('subject, preheader, block_json')
    .eq('id', id)
    .maybeSingle()
  if (error || !data) return fail('That email no longer exists.')

  // A test shows the same live Event and Circle cards a real send will, not the snapshot saved with the draft.
  // Loaded on demand: data-blocks is server-only and reads the database, and the draft-preservation probe (LIVE-877)
  // imports this module with only the draft transports stubbed.
  const { resolveDataBlockRefs } = await import('@/lib/email-studio/data-blocks')
  // Same parse the real send uses (docFromRow): a native node document keeps its placements. The legacy
  // parse drops object cells, which sent a blank body in a test while the real send was fine.
  const layout = await resolveDataBlockRefs(parseEmailRenderLayout(data.block_json) ?? starterEmailLayout())
  const doc = { layout, subject: data.subject ?? '', preheader: data.preheader ?? '' }
  // A TEST is delivered to the operator's OWN address, so build REAL footer links for them (their own
  // (profileId, lifecycle) token). This makes the footer's "Unsubscribe" + "Manage emails" links live in the
  // exact surface the operator clicks from, instead of the tokenless preview fallback. They can resubscribe on
  // the manage page, so a test click is never a dead end.
  const unsubscribeUrl = buildUnsubscribeUrl({ baseUrl: SITE_URL, profileId: gate.profileId, category: 'lifecycle' })
  const manageUrl = buildManageEmailsUrl({ baseUrl: SITE_URL, profileId: gate.profileId, category: 'lifecycle' })
  const compiled = compileEmailDoc(doc, { unsubscribeUrl, manageUrl })
  if (!compiled.html.trim()) return fail('Add some content before sending a test.')

  const vars = exampleMergeVars()
  const fallbacks = MERGE_TAG_DEFAULT_FALLBACKS
  const subject = applyMergeTags(compiled.subject || 'Your email', vars, { fallbacks, escape: false })
  const html = applyMergeTags(compiled.html, vars, { fallbacks })
  const text = applyMergeTags(compiled.text, vars, { fallbacks, escape: false })

  // Send the test from the SAME resolved From header the real send uses (per-campaign from_address →
  // EMAIL_BROADCAST_FROM → default, with from_name on top), so the test shows EXACTLY what recipients see —
  // including a custom sender address like Daniel Tyack <danieltyack@send.frequencylocal.com>, not the noreply.
  const from = await resolveCampaignFromHeader(id)

  // A rejected send (e.g. Resend refusing while a tracking domain is unverified) must NOT bubble up as an
  // unhandled server-action error and trip the admin error boundary ("this view didn't load"). Catch it and
  // return a friendly, actionable failure so the composer shows an inline message and the page stays alive.
  try {
    // Queue it, do not call the provider inline: with durable acceptance on, only a queue job carries the trusted
    // context the provider boundary requires, so an inline send is refused. process-queue delivers it within minutes.
    // Loaded on demand like data-blocks above: the draft-preservation probe (LIVE-877) stubs '@/lib/email' with a
    // single export, and nothing there sends a test.
    const { enqueueEmail } = await import('@/lib/email')
    await enqueueEmail({ to, from, subject: `[Test] ${subject}`, html, text })
  } catch (e) {
    // Surface the provider's ACTUAL reason to the operator (this is a staff-gated action, so the raw
    // Resend error is safe + useful here) instead of throwing, which would trip the admin error boundary
    // ("this view didn't load"). Strip our internal prefix so the message reads cleanly.
    const raw = e instanceof Error ? e.message : String(e)
    const detail = raw.replace(/^\[email\]\s*send failed:\s*/i, '').trim()
    console.error('[email-studio] test send failed', e)
    return fail(`The email provider rejected this send: ${detail || 'unknown error'}. The page is fine; fix the cause in Resend and try again.`)
  }
  await db.from('campaigns').update({ test_sent_at: new Date().toISOString() }).eq('id', id)

  revalidatePath(CAMPAIGN_CONSOLE)
  return ok({ to })
}

/**
 * Delete a DRAFT email. Writer-gated, restricted to status 'draft' so a scheduled / sent campaign can never
 * be removed here, AND owner-scoped (created_by = the caller) so an operator can only ever delete their own
 * draft — matching discardDraftIfEmpty. A shared sent campaign is untouched (delete never reaches it).
 */
export async function deleteEmailDraft(id: string): Promise<ActionResult> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)

  const db = createAdminClient()
  const { error } = await db
    .from('campaigns')
    .delete()
    .eq('id', id)
    .eq('status', 'draft')
    .eq('created_by', gate.profileId)
  if (error) return fail('Could not delete this draft. Try again.')

  revalidatePath(CAMPAIGN_CONSOLE)
  return ok()
}

/**
 * Discard a draft ONLY if it is still pristine — the abandoned-draft cleanup for the CRM member composer,
 * which mints a draft the instant its popup opens. Called when the popup closes: a draft that has a
 * subject/preheader/body, any authored block content, a send, a test send, a schedule, a recipient count,
 * or a sequence phase is KEPT (the operator may resume it, per "pick up where you left off"); a pristine
 * empty one is removed so it never clutters the Email Studio list. Writer-gated + owner-scoped +
 * status-guarded, so it can only ever remove the caller's own untouched draft. Best-effort: a miss is
 * harmless (opening then closing without editing just leaves nothing behind).
 */
export async function discardDraftIfEmpty(id: string): Promise<ActionResult> {
  const gate = await writerGate()
  if (!gate.ok) return fail(gate.error)

  const db = createAdminClient()
  const { data } = await db
    .from('campaigns')
    .select(PRISTINE_COLS)
    .eq('id', id)
    .eq('status', 'draft')
    .maybeSingle()
  const row = data as DraftPristineRow | null
  if (!row) return ok()
  if (!isPristineDraft(row)) return ok()

  await db.from('campaigns').delete().eq('id', id).eq('status', 'draft').eq('created_by', gate.profileId)
  revalidatePath(CAMPAIGN_CONSOLE)
  return ok()
}
