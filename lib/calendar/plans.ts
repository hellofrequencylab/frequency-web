// SPACE PLANS, the pure half (ADR-1386). A Plan is the working record behind one or more
// Pencils and Productions. No React, no Supabase.

import { isAssetRef, type AssetRef } from '@/lib/library/asset-ref'
import { calendarPresentation, entryStage, type CalendarPresentation, type EntryStage } from './registry'
import { withReturnPath } from '@/lib/events/return-path'
import { projectStatus, type ProjectStatus } from './project-status'
import { projectVisibility, type ProjectVisibility } from './project-privacy'

export const PLAN_STAGES = ['pencil', 'plan', 'production'] as const
export type PlanStage = (typeof PLAN_STAGES)[number]

// 'client' is a client project opened from a pipeline deal (SCAN-1388), shown as a Deal. Like maintenance
// it has no Studio to open: the Plan IS the work. Its link back to the deal lives in lib/crm/client-plan.ts.
// 'feature' (a feature request) and 'general' (a plain project) arrived with migration 20270346900000
// (owner 2026-12-01: "Deals can be a type of project. Event can be another. Feature Request another").
export const PLAN_TARGETS = ['event', 'journey', 'program', 'maintenance', 'client', 'feature', 'general'] as const
type PlanTargetKind = (typeof PLAN_TARGETS)[number]

/**
 * CLIENT STAGES (SCAN-1405, four places plan, ADR-1994). A client Plan is a project the team works
 * for someone who already bought, so it never walks the event steps (Pencil, Planning, Production):
 * there is nothing to pencil and nothing to publish. It moves Setup, Launch, Running, Done instead,
 * stored in the same `space_plans.stage` column under their own values (migration 20270346700000).
 *
 * The event half of the code never sees these values: `mapPlanRow` keeps `stage` an event stage
 * (a client value reads as `plan`) and carries the client stage beside it as `clientStage`, so every
 * Record keyed by PlanStage, the publish lag and the calendar's stage mirror stay exactly as they were.
 */
export const CLIENT_STAGES = [
  { key: 'client_setup', label: 'Setup', hint: 'Signed. The team is getting everything ready for the client.' },
  { key: 'client_launch', label: 'Launch', hint: 'Going out the door with the client this week.' },
  { key: 'client_running', label: 'Running', hint: 'Live and in their hands. The team keeps it going.' },
  { key: 'client_done', label: 'Done', hint: 'Wrapped up. Nothing left to do for this client.' },
] as const
export type ClientStage = (typeof CLIENT_STAGES)[number]['key']

/** Where every client Plan starts. */
export const CLIENT_STAGE_START: ClientStage = 'client_setup'

/** The client stage a value names, or null when it is not one. */
export function clientStage(value: string | null | undefined): ClientStage | null {
  return CLIENT_STAGES.some((s) => s.key === value) ? (value as ClientStage) : null
}

/** The client stage a stored client Plan reads as. A client Plan stored on an event stage (one
 *  started before the client stages existed, or while their migration was still on its way) has not
 *  launched anything yet, so it reads as Setup. Never an event stage. */
export function clientStageOf(stored: string | null | undefined): ClientStage {
  return clientStage(stored) ?? CLIENT_STAGE_START
}

/** The word a client stage shows as ("Setup"), or the raw value for one that is not. */
export function clientStageLabel(stage: string): string {
  return CLIENT_STAGES.find((s) => s.key === stage)?.label ?? stage
}

/** True for a client Plan (SCAN-1388): one started from a deal, which takes client stages. */
export function isClientPlan(plan: { targetKind?: string | null } | null | undefined): boolean {
  return plan?.targetKind === 'client'
}

export interface PlanLink {
  url: string
  label: string
}

/**
 * ONE image a Plan holds (PROG-CAL14): a reference to a Loom asset, never an upload of its own.
 * The SAME `{ assetId, url }` shape every block document stores (ADR-1130), which is what lets the
 * usage index find a Plan by asset id and what keeps the thumbnail painting from the cached url
 * when nothing re-resolves it.
 */
export type PlanFile = AssetRef

export interface SpacePlan {
  id: string
  spaceId: string
  title: string
  stage: PlanStage
  notes: string | null
  links: PlanLink[]
  /** Loom images attached to this Plan, in the order the team put them. */
  files: PlanFile[]
  targetKind: PlanTargetKind
  /** Where a client Plan is (SCAN-1405): Setup, Launch, Running or Done. Null on every other Plan,
   *  whose `stage` is the event step. Optional so a Plan built by hand elsewhere still fits. */
  clientStage?: ClientStage | null
  playbookId: string | null
  ownerProfileId: string | null
  createdBy: string | null
  archivedAt: string | null
  /** The day a Pencil hold lapses (yyyy-mm-dd), or null when the Plan holds nothing. Optional so a
   *  Plan built before the calendar suite migration still satisfies the type. */
  holdUntil?: string | null
  /** The project's start and due days (YYYY-MM-DD) and the owner's status (SCAN-1417). Optional so a
   *  Plan built by hand elsewhere still fits; Overdue is derived (lib/calendar/project-status.ts). */
  startOn?: string | null
  dueOn?: string | null
  status?: ProjectStatus
  /** The project's Labels (fixed fields plus Labels, owner 2026-12-15). Optional so a Plan built by hand still fits. */
  labels?: string[]
  /** When a Feature request left Triage (owner 2026-12-15). Null on a request still waiting, and on every other type. */
  acceptedAt?: string | null
  /** Team (the default) or Private: only its owner, the people on it and Space Admins read a Private one. */
  visibility?: ProjectVisibility
  createdAt: string
  updatedAt: string
}

export const PLAN_COLS =
  'id, space_id, title, stage, notes, links, files, target_kind, playbook_id, owner_profile_id, created_by, archived_at, hold_until, start_on, due_on, status, labels, accepted_at, visibility, created_at, updated_at'

export interface PlanInput {
  title: string
  notes?: string | null
  links?: PlanLink[] | null
  files?: PlanFile[] | null
  stage?: string | null
  targetKind?: string | null
  playbookId?: string | null
}

/**
 * The columns a person edits on a Plan, as `PlanInput` names them: what the drawer's rail form
 * writes through `saveSpacePlan` (ADR-1468, PROG-CAL2) and what Vera may set one at a time
 * (PROG-CAL11). `playbookId` is also a written column but is not here on purpose: a Plan takes
 * its playbook when it is started from one (`startPlanFromPlaybook`), so neither the drawer nor
 * Vera has any business changing it. Lives beside `PlanInput` so the list and the type cannot drift
 * apart without the test beside the drawer noticing.
 */
export const PLAN_WRITES = ['title', 'notes', 'stage', 'targetKind', 'links', 'files'] as const satisfies readonly (keyof PlanInput)[]

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TITLE = 200
const MAX_NOTES = 20_000
/** The most links a Plan keeps. Exported because the drawer's repeat control needs the SERVER cap:
 *  `parsePlanLinks` slices to it, so a 21st row typed in the drawer would be dropped on save with
 *  nothing said — the exact failure `RailManifestRepeat`'s `max` exists to prevent (PROG-CAL2). */
export const PLAN_MAX_LINKS = 20
const MAX_LINKS = PLAN_MAX_LINKS
/** The most images a Plan keeps. Exported for the same reason as PLAN_MAX_LINKS: the repeat
 *  control stops offering Add here, so a row typed past the cap is never dropped in silence. */
export const PLAN_MAX_FILES = 10

export function planStage(value: string | null | undefined): PlanStage | null {
  return PLAN_STAGES.includes(value as PlanStage) ? (value as PlanStage) : null
}

/** The entry stage a Plan stage IS. A Plan and the dates on it are the same three steps under two
 *  spellings (`plan` in `space_plans.stage`, `planning` in `space_calendar_entries.stage`), so the
 *  word and the colour come from one row of lib/calendar/registry.ts for both. */
const PLAN_STAGE_ENTRY: Record<PlanStage, EntryStage> = {
  pencil: 'pencil',
  plan: 'planning',
  production: 'production',
}

/**
 * 🔴 THE ONE PLACE A STAGE VALUE BECOMES A WORD (LIVE-470).
 *
 * Five files used to spell this out by hand: the Studio manifest, the Calendar settings board, the
 * Workflow board's two tables, the workspace's optimistic `sourceLabel` and the drawer's summary.
 * That is how they drifted (LIVE-461: "Planning" in the drawer's summary, "Plan" in the picker
 * right below it). They all read this now, and this reads the registry, so a stage has one word
 * across the board, the drawer, the grid chip, the List pill and the popup.
 *
 * Takes a `WorkflowStage` too, so the board's Cancelled option needs no special case.
 */
export function planStageLabel(stage: string): string {
  if (clientStage(stage)) return clientStageLabel(stage)
  const mapped = PLAN_STAGE_ENTRY[stage as PlanStage]
  return entryStage(mapped ?? stage)?.label ?? stage
}

/** The form, colour and word a Plan stage shows in, straight from the calendar registry. */
export function planStagePresentation(stage: string): CalendarPresentation {
  return calendarPresentation({ stage: PLAN_STAGE_ENTRY[stage as PlanStage] ?? stage }, 'team')
}

function planTarget(value: string | null | undefined): PlanTargetKind | null {
  return PLAN_TARGETS.includes(value as PlanTargetKind) ? (value as PlanTargetKind) : null
}

export function parsePlanLinks(raw: unknown): PlanLink[] {
  if (!Array.isArray(raw)) return []
  const out: PlanLink[] = []
  for (const item of raw.slice(0, MAX_LINKS)) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const url = typeof rec.url === 'string' ? rec.url.trim() : ''
    if (!/^https?:\/\//i.test(url) || url.length > 2000) continue
    const label = typeof rec.label === 'string' ? rec.label.trim().slice(0, 80) : ''
    out.push({ url, label: label || url })
  }
  return out
}

/**
 * The images a Plan keeps, from whatever was handed in (PROG-CAL14).
 *
 * A stored id that points at nothing is worse than no image at all: the usage index would count a
 * ref the Loom cannot resolve, and safe delete would refuse a delete for a phantom. So a row is
 * kept only when it is a real reference, an id in UUID shape beside an http(s) url, and the same
 * asset twice is kept once (two refs to one picture would double its usage count and buy nothing).
 * Everything else is dropped rather than repaired, exactly as `parsePlanLinks` drops a bad url.
 */
export function parsePlanFiles(raw: unknown): PlanFile[] {
  if (!Array.isArray(raw)) return []
  const out: PlanFile[] = []
  const seen = new Set<string>()
  for (const item of raw.slice(0, PLAN_MAX_FILES)) {
    if (!isAssetRef(item)) continue
    const assetId = item.assetId.trim()
    const url = item.url.trim()
    if (!UUID_RE.test(assetId)) continue
    if (!/^https?:\/\//i.test(url) || url.length > 2000) continue
    if (seen.has(assetId)) continue
    seen.add(assetId)
    out.push({ assetId, url })
  }
  return out
}

/** Derive the Plan stage from the dates and events it already holds. A someday Plan stays `plan`. */
export function derivePlanStage(opts: {
  entryStages: readonly (string | null | undefined)[]
  hasProductionEvent: boolean
}): PlanStage {
  if (opts.hasProductionEvent) return 'production'
  const stages = opts.entryStages.map((s) => s ?? '')
  if (stages.length === 0) return 'plan'
  if (stages.every((s) => s === 'pencil' || s === '')) return 'pencil'
  return 'plan'
}

/**
 * The client stage a drawer save should WRITE, or null when it writes none (SCAN-1405).
 *
 * Only a real client stage that differs from the stored one is written. So a save that did not
 * touch the stage writes nothing to the column, which is what keeps every client Plan saving while
 * the stage check migration is still on its way: the only write that could be refused is a person
 * choosing a new client stage, and that one returns a sentence (`CLIENT_STAGE_REFUSED`).
 */
export function nextClientStageWrite(requested: string | null | undefined, stored: ClientStage | null | undefined): ClientStage | null {
  const next = clientStage(requested)
  if (!next) return null
  return next === (stored ?? CLIENT_STAGE_START) ? null : next
}

/** What a person reads when the database does not take a client stage yet (its check migration is
 *  not applied). Everything else on the Plan was saved. */
export const CLIENT_STAGE_REFUSED =
  'Your changes are saved, but client stages are not switched on yet, so the stage stayed where it was. Try the stage again in a little while.'

/** What a person reads when something tries to put a client Plan on an event step. */
export const CLIENT_STAGE_ONLY = 'A client Plan moves through Setup, Launch, Running and Done, not the event steps.'

/** THE GATE ON THE PUBLISH SEAM'S FAIL-SAFE (PROG-CAL3, AGENTS.md "every fail-safe needs a gate
 *  that notices it fired").
 *
 *  Publishing a Production advances its Plan to `production` BEST-EFFORT: the event row already
 *  exists by then, so a thrown transition would leave a published event and an error message
 *  telling the host their event failed to be created. The cost of that choice is that the Plan can
 *  silently lag, which is exactly the "swallowed error is an invisible regression" failure mode.
 *
 *  So the lag is DERIVED and shown, never assumed away: a Plan with a date that already carries a
 *  `published_event_id` is a Plan that reached Production, whatever its stage column says. The
 *  drawer's readiness bar renders this beside the manifest gaps, and one save fixes it. */
export function planPublishLag(opts: {
  stage: PlanStage
  hasPublishedEvent: boolean
  /** A client Plan has no Production to catch up to (SCAN-1405), so it never lags. */
  targetKind?: string | null
}): string | null {
  if (opts.targetKind === 'client') return null
  if (!opts.hasPublishedEvent || opts.stage === 'production') return null
  return 'This Plan already has a published event. Set its stage to Production to catch it up.'
}

export function parsePlanInput(input: PlanInput): { data: PlanWrite } | { error: string } {
  const title = typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim() : ''
  if (!title) return { error: 'Give the Plan a title.' }
  if (title.length > MAX_TITLE) return { error: 'The title is too long.' }
  const notes =
    typeof input.notes === 'string' && input.notes.trim()
      ? input.notes.trim().slice(0, MAX_NOTES)
      : null
  const stage = planStage(input.stage) ?? 'plan'
  const targetKind = planTarget(input.targetKind) ?? 'event'
  const playbookId =
    typeof input.playbookId === 'string' && UUID_RE.test(input.playbookId) ? input.playbookId : null
  return {
    data: {
      title,
      notes,
      links: parsePlanLinks(input.links),
      files: parsePlanFiles(input.files),
      stage,
      target_kind: targetKind,
      playbook_id: playbookId,
    },
  }
}

/**
 * A hold date the `hold_until` date column takes: a real calendar day written yyyy-mm-dd, or null.
 * `2027-02-30` is not a day and is refused (null), the same as a time or free text; the caller
 * decides whether null means "clear" or "not valid" (see `parseHoldUntilInput`). Pure.
 */
export function normalizeHoldUntil(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim())
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(Date.UTC(y, mo - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null
  return `${m[1]}-${m[2]}-${m[3]}`
}

/** What the hold door takes: a day, or an empty value / null to release the hold. A string that is
 *  not a day is an error rather than a silent clear. */
export function parseHoldUntilInput(raw: unknown): { holdUntil: string | null } | { error: string } {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) return { holdUntil: null }
  const day = normalizeHoldUntil(raw)
  return day ? { holdUntil: day } : { error: 'Pick a real day for the hold.' }
}

export type PlanWrite = {
  title: string
  notes: string | null
  links: PlanLink[]
  files: PlanFile[]
  stage: PlanStage
  target_kind: PlanTargetKind
  playbook_id: string | null
}

export function mapPlanRow(r: {
  id: string
  space_id: string
  title: string
  stage: string
  notes: string | null
  links: unknown
  files: unknown
  target_kind: string
  playbook_id: string | null
  owner_profile_id: string | null
  created_by: string | null
  archived_at: string | null
  hold_until?: string | null
  start_on?: string | null
  due_on?: string | null
  status?: string | null
  labels?: string[] | null
  accepted_at?: string | null
  visibility?: string | null
  created_at: string
  updated_at: string
}): SpacePlan {
  return {
    id: r.id,
    spaceId: r.space_id,
    title: r.title,
    stage: planStage(r.stage) ?? 'plan',
    notes: r.notes,
    links: parsePlanLinks(r.links),
    files: parsePlanFiles(r.files),
    targetKind: planTarget(r.target_kind) ?? 'event',
    clientStage: r.target_kind === 'client' ? clientStageOf(r.stage) : null,
    playbookId: r.playbook_id,
    ownerProfileId: r.owner_profile_id,
    createdBy: r.created_by,
    archivedAt: r.archived_at,
    holdUntil: normalizeHoldUntil(r.hold_until),
    startOn: normalizeHoldUntil(r.start_on),
    dueOn: normalizeHoldUntil(r.due_on),
    status: projectStatus(r.status),
    labels: Array.isArray(r.labels) ? r.labels : [],
    acceptedAt: r.accepted_at ?? null,
    visibility: projectVisibility(r.visibility),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }
}

/** What a target's create door is handed. BOTH identifiers, deliberately.
 *
 *  🔴 THE TWO NAMES FOR A SPACE ARE NOT INTERCHANGEABLE, and pretending they were is the whole of
 *  PROG-CAL8's defect. This used to take `spaceId` alone, and `resolveEditor` sets that to
 *  `space.id` — a UUID. Two of the four doors led somewhere that resolves a SLUG:
 *
 *    • `/journeys/new?space=` is read by `getVisibleSpaceBySlug`, which queries `.eq('slug', norm)`.
 *      A UUID never matched, so the page took its `!space` branch and `redirect('/spaces')` fired.
 *      The owner pressed "Make it a Production" and landed on the Spaces directory.
 *    • `/spaces/<seg>/settings/...` is a `[slug]` segment. A UUID there is a 404.
 *
 *  So each target is handed both and uses the one its destination actually resolves, rather than
 *  every door being bent to one identifier that only the event door ever wanted. `/events/new`
 *  genuinely compares `?space=` against `s.id` (see its `defaultGroupId`), and changing that would
 *  break the Duplicate and circle roads that share the param. The asymmetry is in the destinations;
 *  hiding it here is what made it invisible. */
export interface PlanTargetHrefOpts {
  /** The Space's UUID. For a destination that resolves a Space by id. */
  spaceId: string
  /** The Space's URL slug. For a `[slug]` route segment, or a page that looks the Space up by slug. */
  spaceSlug: string
  planId: string
  entryId?: string
}

export interface PlanTargetDef {
  kind: PlanTargetKind
  label: string
  /** Studio create path when this target has one. Null for maintenance and client. */
  createHref: ((opts: PlanTargetHrefOpts) => string) | null
}

export const PLAN_TARGET_DEFS: readonly PlanTargetDef[] = [
  {
    kind: 'event',
    label: 'Event',
    // `?space=` here is an ID on purpose: /events/new matches it against the ids of the scopes the
    // caller runs. This door always worked.
    createHref: ({ spaceId, spaceSlug, planId, entryId }) => {
      const q = new URLSearchParams({ space: spaceId, plan: planId })
      if (entryId) q.set('pencil', entryId)
      // Publishing comes back to the Space calendar this door lives on (LIVE-2319).
      return withReturnPath(`/events/new?${q.toString()}`, `/spaces/${spaceSlug}/settings/calendar`)
    },
  },
  {
    kind: 'journey',
    label: 'Journey',
    // `?space=` here is a SLUG: that is the documented contract of /journeys/new, whose Space road
    // swaps the gate from the member tier to managing the named Space. `?plan=` is read there too
    // now, and the Journey it creates carries `journey_plans.space_plan_id` back to this Plan.
    createHref: ({ spaceSlug, planId }) => `/journeys/new?space=${spaceSlug}&plan=${planId}`,
  },
  {
    kind: 'program',
    label: 'Program',
    // The Program owner surface, which is a real page at this exact segment — the old href pointed
    // at `/spaces/<id>/settings`, where there is only a layout and no page at all.
    //
    // The Plan rides along (PROG-CAL9). It landed in the same change that made the page READ it:
    // the page names the Plan on screen and threads it into createSpaceProgramAction, which
    // authorizes it through getSpacePlan, writes `topical_channels.space_plan_id` on the insert and
    // advances the Plan to Production. A parameter nothing read would have been the same class of
    // lie as an href nothing serves, which is why PROG-CAL8 left it out.
    createHref: ({ spaceSlug, planId }) => `/spaces/${spaceSlug}/settings/program?plan=${planId}`,
  },
  { kind: 'maintenance', label: 'Maintenance', createHref: null },
  // A Client Plan is started from its deal (lib/crm/client-plan.ts), never from a Studio. Shown as a Deal
  // (owner 2026-12-01: "Deals can be a type of project").
  { kind: 'client', label: 'Deal', createHref: null },
  { kind: 'feature', label: 'Feature request', createHref: null },
  { kind: 'general', label: 'General', createHref: null },
]

export function planTargetDef(kind: string | null | undefined): PlanTargetDef {
  return PLAN_TARGET_DEFS.find((d) => d.kind === kind) ?? PLAN_TARGET_DEFS[0]
}

/** Explicit skipped dates survive regeneration: never infer a gap back into the cadence. */
export function keepExplicitExceptions(
  generatedDayKeys: readonly string[],
  exceptionDates: readonly string[],
): string[] {
  const skip = new Set(exceptionDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  return generatedDayKeys.filter((d) => !skip.has(d))
}

/** WAITING IN TRIAGE (owner ruling 2026-12-15: "New Feature requests wait in Triage, out of every other
 *  view, until accepted"). A Feature request nobody has answered yet. */
export function isInTriage(plan: Pick<SpacePlan, 'targetKind' | 'acceptedAt'>): boolean {
  return plan.targetKind === 'feature' && !plan.acceptedAt
}
