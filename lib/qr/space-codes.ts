// SPACE-SCOPED managed codes (ENTITY-SPACES-BUILD §C, Phase 2 "QR studio per space"). The library
// behind the owner QR surface: list a Space's codes, create a code (capped per plan), and set a
// code's splash landing. The space-scoped analog of lib/qr/codes.ts (the pure slug/destination
// helpers) + the existing admin QR studio, but tenant-isolated by space_id.
//
// Backed by the service-role admin client plus UNTYPED casts (space_id + splash are not in the
// generated DB types yet, ADR-246, mirroring lib/crm/pipeline.ts and lib/spaces/memberships.ts). The
// server is the authority for "which space" and "what may this caller do here" (P5): every
// Space write requires its active owner or a fresh direct editing seat. Staff preview is read-only.
// READS fail-safe ([] / null); WRITES fail-closed (a permission miss returns an error, writes
// nothing).
//
// TENANCY: every read filters by space_id, and createSpaceCode stamps space_id on insert, so a caller
// for Space A can never list or mutate Space B's codes. setCodeSplash re-resolves the code's OWN
// space_id and gates on that Space, so a code id from another Space is rejected before any write.
//
// THE PER-PLAN CAP NUMBER is decided HERE, not in the DB: it is a product policy (it changes with plans),
// so spaceCodeLimit reads it in app code. The COUNT against that number happens in the database, in the
// same locked call as the insert (lib/qr/code-quota.ts), so two requests cannot both take the last place.
//
// VOICE: the owner-facing error strings obey CONTENT-VOICE (plain, no narrated feelings, no em/en
// dashes). The owner types code titles/targets; the form + §10 checklist guard those.

import { boundRpc } from '@/lib/supabase/bound-rpc'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, loadRootSpaceId } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getCurrentTeamAccess } from '@/lib/spaces/team-access'
import { isJanitor } from '@/lib/core/roles'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { checkSpaceFunnelMeter } from '@/lib/spaces/counted-meters'
import {
  generateSlug,
  normalizeSlug,
  isValidSlug,
  isValidTargetUrl,
  type DestinationType,
} from './codes'
import { createCodesWithinCap } from './code-quota'
import { pointsToCode, validDestination } from './code-batch'
import { appShortLinkUrl, shortLinkUrl, withMedium } from './links'
import { normalizeSplash, type Splash } from './splash'
import { completeReachRows } from '@/lib/spaces/reach-pages'
import type { ScanRow } from './analytics'

// ── Per-plan code cap ────────────────────────────────────────────────────────────────────────────
//
// How many managed codes a Space may own, by plan label (spaces.plan). 🔴 THIS USED TO BE ITS OWN
// HARDCODED LADDER (`PLAN_CODE_CAPS`), a third plan→number map beside the gates and the meters, and
// it had drifted: it still carried `starter` and `pro`, two tiers retired by ADR-552, and it had no
// `collective` row at all when Collective became a first-class tier. A Space on a retired label got a
// number nobody had decided in years, and the number the pricing page published for QR codes was a
// different number entirely.
//
// It now reads the ONE quantity map (`space_qr` in lib/pricing/feature-meters.ts), so the cap a Space
// hits and the cap the ladder advertises are the same value, and the retired labels resolve through
// `asSpacePlan` (pro / practitioner / partner → business, whitelabel → independent) instead of
// carrying their own stale numbers.
//
// ⚠️ THIS CAP BITES TODAY, unlike the contact and send meters, and Phase 3b deliberately does not
// change that. Routing it through `featureGatesLive()` would turn a live limit OFF, which is a
// regression dressed as a refactor. It stays always-on, and gains the grandfather rule it never had
// (see createSpaceCode): the effective cap is never below the count a Space already holds.

import { allowanceAt } from '@/lib/pricing/feature-meters'
import { asSpacePlan } from '@/lib/pricing/plans'
import { spaceAllowanceVerdict } from '@/lib/pricing/space-allowance'
import { CREW_SPACE_METER_FLOORS } from '@/lib/pricing/meter-limits'
import { profilePaysForCrew } from '@/lib/pricing/paying-accounts'

/** The meter key the QR code ladder is published on. */
const QR_METER_KEY = 'space_qr'

/** An unlimited rung still needs a finite number here, because the caller compares a count against it.
 *  Large enough that no real Space reaches it, small enough to stay a plain integer. */
const UNLIMITED_CODE_CAP = 100_000

/** The code cap for a plan label, read from the `space_qr` meter. An unset / unknown / retired plan
 *  narrows through `asSpacePlan` (unknown → 'free', the smallest, so a misconfigured plan is never
 *  over-granted). An unlimited rung reads as UNLIMITED_CODE_CAP. PURE. */
export function codeCapForPlan(plan: string | null | undefined): number {
  const allowance = allowanceAt(QR_METER_KEY, asSpacePlan(plan ?? null))
  return allowance == null ? UNLIMITED_CODE_CAP : allowance
}

/** Crew's own editable-code number (owner ruling 2026-12-12, LIVE-3683): a Crew Space stays plan `free`,
 *  so the floor lifts the free rung only. */
const CREW_CODE_FLOOR = CREW_SPACE_METER_FLOORS[QR_METER_KEY] ?? 0

/** Resolve the studio from the same effective allowance as single and batch creation.
 *  A Space's projected plan alone cannot describe settled grants, inheritance or waived limits. */
export async function spaceCodeCap(space: { id: string; ownerProfileId?: string | null }): Promise<number | null> {
  return spaceCodeLimit(space.id, space.ownerProfileId)
}

/** The number the quota writer enforces for this Space, or null when nothing is enforced (the platform root
 *  hub, a Space staff exempted, an unlimited plan). Resolved through the shared meter seam (ADR-917), then
 *  lifted to the Crew floor (LIVE-3683). `alwaysOn` because this cap is live today. */
export async function spaceCodeLimit(spaceId: string, ownerProfileId: string | null | undefined): Promise<number | null> {
  const verdict = await spaceAllowanceVerdict(spaceId, QR_METER_KEY, 0, { alwaysOn: true })
  if (!verdict.enforced) return null
  const allowance = verdict.allowance ?? 0
  const crewLift = verdict.plan === 'free' && allowance < CREW_CODE_FLOOR &&
    await profilePaysForCrew(ownerProfileId ?? null)
  return crewLift ? CREW_CODE_FLOOR : allowance
}

// ── Types ────────────────────────────────────────────────────────────────────────────────────────

/** One space-scoped managed code as the owner surface consumes it (camelCased). A subset of the
 *  qr_codes columns the QR studio shows: identity + destination + live status + scan count + whether
 *  it carries a splash. */
export interface SpaceCode {
  id: string
  slug: string
  title: string
  destinationType: DestinationType
  targetUrl: string | null
  active: boolean
  scanCount: number
  /** Whether this code has a splash landing (the resolver renders it / redirects via its CTA). */
  hasSplash: boolean
  splash: Splash | null
  createdAt: string
}

/** The fields the owner provides to create a code. v1 supports the 'url' destination (any link); the
 *  other destination types stay on the admin studio. An optional custom slug; otherwise generated. */
export interface CreateSpaceCodeInput {
  title: string
  /** Any http(s) URL or a site-relative path (validated like the resolver's targets). */
  targetUrl: string
  /** An optional custom slug (normalized + uniqueness-checked); blank = a generated short slug. */
  slug?: string
  /** LEAD-GRAB (CRM Phase 3, front door #1): mark this a Space lead-grab code (purpose 'lead'). A scan
   *  then captures the scanner as a sealed Space lead with the door auto-stamped, without changing where
   *  the code redirects. See app/q/[slug]/route.ts + lib/crm/lead-capture.ts. */
  leadGrab?: boolean
  /** The lead-grab code opens an offer. A scan stops once at /unlock/offer/<slug> to ask about marketing
   *  email (lib/qr/offer-ask.ts); opening the offer is not a yes. Stored as source_tag='offer'. Ignored
   *  unless leadGrab is set. */
  offer?: boolean
}

// Hard caps so a malformed/hostile input can never store an unbounded value.
const MAX_TITLE_LEN = 120

// ── IO: the untyped admin-client seam (space_id/splash not in generated types yet, ADR-246) ────────

type CodeRow = {
  id: string
  slug: string
  title: string
  destination_type: string
  target_url: string | null
  active: boolean
  scan_count: number | null
  splash: unknown
  created_at: string
}

const CODE_COLS =
  'id, slug, title, destination_type, target_url, active, scan_count, splash, created_at'

/** A loosely-typed admin handle to qr_codes (untyped because space_id/splash aren't in the generated
 *  types yet, ADR-246). */
function codesTable(): {
  select: (cols: string) => {
    eq: (col: string, val: string) => {
      eq?: (col: string, val: string) => unknown
      order: (col: string, opts: { ascending: boolean }) => Promise<{
        data: CodeRow[] | null
        error: unknown
      }>
      maybeSingle: () => Promise<{ data: CodeRow | null; error: unknown }>
    }
  }
} {
  const db = createAdminClient() as unknown as {
    from: (t: string) => ReturnType<typeof codesTable>
  }
  return db.from('qr_codes')
}

/** Map a DB code row to the app's SpaceCode. A splash is "present" when it normalizes to a valid
 *  Splash (a malformed/cleared blob reads as no splash). */
function mapCodeRow(r: CodeRow): SpaceCode {
  const splash = normalizeSplash(r.splash)
  const dt = (['url', 'node', 'circle', 'event'] as const).includes(r.destination_type as DestinationType)
    ? (r.destination_type as DestinationType)
    : 'url'
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    destinationType: dt,
    targetUrl: r.target_url ?? null,
    active: r.active !== false,
    scanCount: typeof r.scan_count === 'number' ? r.scan_count : 0,
    hasSplash: splash !== null,
    splash,
    createdAt: r.created_at,
  }
}

/** Read a Space's codes (service-role; FAIL-SAFE to []), newest first. Filters by space_id, so it
 *  only ever returns THIS Space's codes (tenant isolation). */
async function readSpaceCodes(spaceId: string): Promise<SpaceCode[]> {
  try {
    const { data, error } = await codesTable()
      .select(CODE_COLS)
      .eq('space_id', spaceId)
      .order('created_at', { ascending: false })
    if (error || !data) return []
    return data.map(mapCodeRow)
  } catch {
    return []
  }
}

// ── PUBLIC SERVER HELPERS (all gated / validated server-side) ─────────────────────────────────────

/**
 * A Space's managed codes for the owner QR surface. Gated on canEditProfile (owner / admin / editor)
 * OR a platform janitor previewing as staff; WRITES (createSpaceCode / setCodeSplash) stay on
 * canEditProfile. FAIL-SAFE to [] for an anonymous / unauthorized caller or any error. Tenant-scoped:
 * only THIS Space's codes.
 */
export async function listSpaceCodes(spaceId: string): Promise<SpaceCode[]> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!caller?.id || !space || space.id !== spaceId || space.status !== 'active') return []
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []
  return readSpaceCodes(spaceId)
}

/**
 * The raw scan rows for a Space's codes, for the per-space QR analytics (lib/qr/analytics.ts
 * summarizeScans). Gated on canEditProfile OR a janitor staff preview; FAIL-SAFE to []. Tenant-scoped:
 * resolves THIS Space's code ids, then reads only their scans, so a caller never sees another Space's
 * scan log. Returns [] (not all scans) when the Space has no codes, so an empty filter can never leak
 * every Space's rows. The database answers at most 1,000 rows at a time, so every page is read; NULL means
 * the log could not be read whole, and must be shown as unavailable, never as a smaller total.
 */
export async function listSpaceScanRows(spaceId: string): Promise<ScanRow[] | null> {
  const caller = await getCallerProfile()
  const space = await getSpaceById(spaceId)
  if (!caller?.id || !space || space.id !== spaceId || space.status !== 'active') return []
  const caps = await getSpaceCapabilities(space, caller.id, { freshMembership: true })
  if (!caps.canEditProfile && !isJanitor(caller?.webRole)) return []

  try {
    const codes = await readSpaceCodes(spaceId)
    const codeIds = codes.map((c) => c.id)
    // No codes -> no scans. Returning [] here is the guard against an empty `.in([])` filter that
    // some clients treat as "no filter" (which would leak every Space's scans).
    if (codeIds.length === 0) return []
    return await completeReachRows(() => createAdminClient()
      .from('qr_scans')
      .select('id, qr_code_id, profile_id, scanned_at, medium', { count: 'exact' })
      .in('qr_code_id', codeIds))
  } catch {
    return null
  }
}

/**
 * Create a managed code for a Space. Gated on canEditProfile. Enforces the PER-PLAN CAP: reads the
 * Space's plan, counts the Space's existing codes, and refuses past the cap (with a plain message).
 * Validates title + target (a 'url' code points anywhere, like the resolver), normalizes / generates
 * a unique slug, then inserts with space_id stamped. Returns the created code's slug on success.
 * Fail-closed on permission, cap, or validation.
 */
export async function createSpaceCode(
  spaceId: string,
  input: CreateSpaceCodeInput,
): Promise<ActionResult<{ slug: string }>> {
  const caller = await getCallerProfile()
  if (!caller?.id) return fail('Sign in to add a code.')

  const access = await getCurrentTeamAccess(spaceId, 'qr')
  if (!access?.canEditProfile || access.actor !== caller.id)
    return fail('You do not have permission to add a code for this space.')
  const { space } = access

  // Validate the inputs (the form pre-checks, but the server is the authority).
  const title = input.title?.trim().slice(0, MAX_TITLE_LEN) ?? ''
  if (!title) return fail('Give the code a title.')
  const targetUrl = input.targetUrl?.trim() ?? ''
  if (!isValidTargetUrl(targetUrl)) return fail('Use a full web address or a link that starts with /.')

  // PER-PLAN CAP, counted and written in ONE locked database call (code-quota.ts), so two editors taking
  // the last place cannot both get it. A Space already over its plan's number keeps every code it has
  // and is only stopped from adding the next one.
  const cap = await spaceCodeLimit(spaceId, space.ownerProfileId)
  const custom = input.slug?.trim() ? normalizeSlug(input.slug) : ''
  if (input.slug?.trim() && !isValidSlug(custom)) {
    return fail('That custom link is not valid. Use letters, numbers, and hyphens.')
  }

  // A generated slug is retried when another code holds it; a custom one is the owner's to change.
  for (let attempt = 0; attempt < (custom ? 1 : 5); attempt++) {
    const slug = custom || generateSlug()
    // ATTRIBUTION OWNER (mirrors the personal / marketing codes): the writer stamps the creator as
    // owner_profile_id so a scan of this Space code credits their Zaps at signup — the /q resolver
    // drops fq_ref = owner_profile_id for an anonymous scanner and applyReferralAttribution pays out
    // on activation (lib/qr/referral.ts). Without it a Space code logged the scan but credited no one.
    // purpose stays null for a plain marketing code (no QR contact capture in /q). A LEAD-GRAB code
    // sets purpose='lead' so the resolver captures the scanner as a sealed Space lead (down-spill for
    // a member, pending-grab cookie for an anonymous scanner) — the door is stamped once and
    // immutable (lib/crm/lead-capture.ts). An offer rides source_tag='offer', which makes /q ask about email first.
    // Quota checks and slug collisions can outlive an editor's seat or change of owner.
    const latest = await getCurrentTeamAccess(spaceId, 'qr')
    if (!latest?.canEditProfile || latest.actor !== caller.id || latest.space.ownerProfileId !== space.ownerProfileId)
      return fail('You do not have permission to add a code for this space.')
    const result = await createCodesWithinCap({
      spaceId,
      ownerId: caller.id,
      cap,
      codes: [{
        slug,
        title,
        target_url: targetUrl,
        purpose: input.leadGrab ? 'lead' : null,
        source_tag: input.leadGrab && input.offer ? 'offer' : null,
      }],
    })
    if (result.status === 'created' || result.status === 'replayed') return ok({ slug })
    if (result.status === 'over_cap') {
      const allowed = Math.max(cap ?? 0, result.used)
      if (allowed === 0) {
        return fail('Editable QR codes come with Business, and one comes with Crew. You can download your stock Space code above.')
      }
      return fail(`Your plan allows ${allowed.toLocaleString('en-US')} codes. Remove one or upgrade to add more.`)
    }
    if (result.status === 'failed') break
    if (custom) return fail('That custom link is taken. Pick another.')
  }
  return fail('Could not create a code right now. Try again.')
}

/**
 * Set (or clear) a code's SPLASH landing. Gated on canEditProfile of the code's OWN Space (re-resolved
 * from the code row, so a code id from another Space is rejected before any write). Passing null
 * clears the splash (the code returns to its normal redirect). A non-null splash is normalized +
 * validated (lib/qr/splash.ts); an unfixable splash is rejected. Fail-closed on permission.
 */
export async function setCodeSplash(
  codeId: string,
  splash: Splash | null,
): Promise<ActionResult> {
  const caller = await getCallerProfile()
  if (!caller?.id) return fail('Sign in to edit this code.')

  // Re-resolve the code's space_id from the row, so authorization gates on the code's OWN Space (no
  // cross-space edit via a foreign code id).
  let row: { space_id: string | null; splash?: unknown } | null = null
  try {
    const { data } = (await createAdminClient()
      .from('qr_codes')
      .select('space_id, splash')
      .eq('id', codeId)
      .maybeSingle()) as { data: { space_id: string | null; splash?: unknown } | null }
    row = data
  } catch {
    row = null
  }
  if (!row?.space_id) return fail('Code not found.')

  const access = await getCurrentTeamAccess(row.space_id, 'qr')
  if (!access?.canEditProfile || access.actor !== caller.id)
    return fail('You do not have permission to edit this code.')

  // Normalize the incoming splash. null clears it; a non-null but unfixable splash is rejected (so a
  // half-built splash never lands on a scan).
  let stored: Splash | null = null
  if (splash !== null) {
    stored = normalizeSplash(splash)
    if (!stored) return fail('Add a heading to your splash before saving.')
    // Live funnels and splash pages (space_funnels, LIVE-751). Editing a live splash never asks; only
    // a code going from no splash to one does.
    if (row.splash == null) {
      const meter = await checkSpaceFunnelMeter(row.space_id)
      if (!meter.ok) return fail(meter.error)
      const latest = await getCurrentTeamAccess(row.space_id, 'qr')
      if (!latest?.canEditProfile || latest.actor !== caller.id)
        return fail('You do not have permission to edit this code.')
    }
  }

  try {
    const { data, error } = await createAdminClient().from('qr_codes')
      .update({ splash: stored ? { ...stored, links: stored.links.map(link => ({ ...link })) } : null }).eq('space_id', row.space_id).eq('id', codeId)
      .select('id').maybeSingle()
    if (error || !data) return fail('Could not save the splash. Try again.')
  } catch {
    return fail('Could not save the splash. Try again.')
  }
  return ok()
}

// ── One code's details and its destination ───────────────────────────────────────────────────────
//
// The implementations behind lib/qr/code-details-actions.ts (the 'use server' seam the browser calls).
// They live here because they need the service-role client and this is the one Space codes module that
// holds it. A session client cannot do this work: qr_codes lets a member read only the codes they own
// (20260608140000), so a second editor of the Space could not open a colleague's code; UPDATE on
// qr_codes is revoked from every session role (20270345020774); and qr_scans is closed to them
// (20270218000000). So the gate is here, before any privileged read of a Space code is returned and
// before any write: the caller's CURRENT seat in the code's own Space, re-read on every call.

// Read the code's real scope. Space codes also have an attribution owner, who
// might have left that Space, so owner_profile_id alone does not grant access.
async function ownedCode(id: string) {
  if (!id || typeof id !== 'string') return null
  const caller = await getCallerProfile()
  if (!caller?.id) return null
  const db = createAdminClient()
  const [{ data: row, error }, root] = await Promise.all([
    db.from('qr_codes')
      .select('id, slug, space_id, owner_profile_id, destination_type, target_url, purpose, campaign_id, template_id, source_tag, switch_at, alt_target_url, page_path, partner_id, splash, active')
      .eq('id', id).maybeSingle(),
    loadRootSpaceId(),
  ])
  if (error || !row) return null
  if (row.space_id === null || row.space_id === root) {
    if (row.owner_profile_id !== caller.id) return null
    return { row, db, editable: false }
  }
  if (!root) return null
  const access = await getCurrentTeamAccess(row.space_id, 'qr')
  if (!access?.canEditProfile || access.actor !== caller.id) return null
  // Only a plain Space redirect belongs to this editor. Leave specialized
  // flows, campaigns, schedules, member codes and lead capture with their owners.
  const editable = row.destination_type === 'url' && row.purpose == null && row.template_id == null &&
    row.campaign_id == null && row.source_tag == null && row.switch_at == null && row.alt_target_url == null &&
    row.page_path == null && row.partner_id == null && row.splash == null && !!row.target_url
  return { row, db, editable, actor: caller.id }
}

export interface CodeDetails {
  printLink: string
  tagLink: string
  active: boolean
  qr: number | null
  nfc: number | null
  schedule?: { from: string; to: string; at: string; version: string }
  redirect: { target: string; version: string } | null
}

export async function readCodeDetails(id: string): Promise<ActionResult<CodeDetails>> {
  const code = await ownedCode(id)
  if (!code) return fail('This code is unavailable or you no longer manage it.')
  const { db, row, editable } = code
  // Exact count-only queries avoid the row limit and never send scanner
  // identities to the browser. Unavailable counts must not appear as zero.
  async function count(medium: 'qr' | 'nfc') {
    try {
      const result = await db.from('qr_scans').select('id', { count: 'exact', head: true })
        .eq('qr_code_id', id).eq('medium', medium)
      return result.error ? null : result.count
    } catch {
      return null
    }
  }
  const [qr, nfc] = await Promise.all([count('qr'), count('nfc')])
  if (code.actor && row.space_id) {
    const latest = await getCurrentTeamAccess(row.space_id, 'qr')
    if (!latest?.canEditProfile || latest.actor !== code.actor)
      return fail('This code is unavailable or you no longer manage it.')
  }
  const version = code.actor && row.switch_at && row.alt_target_url ? await runSwitch(code,{op:'inspect'}) : null
  const schedule = version && /^[a-f0-9-]{36}$/i.test(version) && row.target_url && row.alt_target_url && row.switch_at
    ? { from:row.target_url,to:row.alt_target_url,at:row.switch_at,version } : undefined
  return ok({
    ...(schedule ? {schedule} : {}),
    printLink: shortLinkUrl(row.slug),
    tagLink: withMedium(appShortLinkUrl(row.slug), 'nfc'),
    active: row.active,
    qr, nfc,
    redirect: editable && row.target_url ? { target: row.target_url, version: row.target_url } : null,
  })
}

// Edit in place, including when a grandfathered Space is at its creation cap.
// The physical link, owner, existing scan history and design never change.
//
// `version` is the destination the editor was looking at. It is NOT updated_at: every scan bumps
// scan_count, which moves updated_at, so a code people were scanning could not be changed at all. The
// write repeats every condition that makes a code a plain redirect, so a schedule, campaign or splash
// added since the page loaded is never overwritten.
export async function retargetSpaceCode(id: string, target: string, version: string): Promise<ActionResult> {
  const code = await ownedCode(id)
  if (!code?.editable || !code.row.space_id) return fail('This code cannot be changed here.')
  const { row, db } = code
  if (row.target_url !== version) return fail('This code changed. Refresh its details and try again.')
  const url = typeof target === 'string' ? target.trim() : ''
  if (!validDestination(url) || !isValidTargetUrl(url)) return fail('Use a full web address or a link that starts with /.')
  if (pointsToCode(url, row.slug)) return fail('Choose a destination other than this code’s own link.')
  // A team seat can be revoked between loading the code and saving the new destination.
  const latest = await getCurrentTeamAccess(code.row.space_id, 'qr')
  if (!latest?.canEditProfile || latest.actor !== code.actor) return fail('This code cannot be changed here.')
  const { data, error } = await db.from('qr_codes')
    .update({ target_url: url, updated_at: new Date().toISOString() })
    .eq('id', id).eq('space_id', code.row.space_id).eq('slug', row.slug).eq('target_url', version).eq('destination_type', 'url')
    .is('purpose', null).is('splash', null).is('template_id', null).is('campaign_id', null)
    .is('source_tag', null).is('switch_at', null).is('alt_target_url', null).is('page_path', null).is('partner_id', null)
    .select('id').maybeSingle()
  if (error || !data) return fail('Could not change the destination. Refresh the details and try again.')
  return ok()
}

type SpaceCodeAccess = NonNullable<Awaited<ReturnType<typeof ownedCode>>>
type SwitchOperation =
  | { op: 'schedule'; target: string; at: string; cap: number | null }
  | { op: 'clear'; version: string }
  | { op: 'inspect' }

async function runSwitch({row, actor, db}: SpaceCodeAccess, request: SwitchOperation) {
  if (!actor || !row.space_id) return null
  const latest = await getCurrentTeamAccess(row.space_id, 'qr')
  if (!latest?.canEditProfile || latest.actor !== actor) return null
  try {
    const rpc = boundRpc<(name: 'space_qr_switch', args: Record<string,unknown>) =>
      Promise<{data:string|null; error:unknown}>>(db)
    const scheduled = request.op === 'schedule' ? request : null
    const result = await rpc('space_qr_switch', {
      _space:row.space_id, _actor:actor, _code:row.id, _slug:row.slug,
      _before:row.target_url, _op:request.op, _after:scheduled?.target ?? null,
      _at:scheduled?.at ?? null, _version:request.op === 'clear' ? request.version : null,
      _cap:scheduled?.cap ?? null,
    })
    return result.error ? null : result.data
  } catch { return null }
}

export async function scheduleCodeSwitch(id:string, version:string, target:string, at:string):Promise<ActionResult> {
  const code = await ownedCode(id)
  if (!code?.editable || !code.row.active || !code.row.space_id || version !== code.row.target_url)
    return fail('Refresh the code details and check your access.')
  const url = typeof target === 'string' ? target.trim() : ''
  if (url === version || !validDestination(url) || !isValidTargetUrl(url) || pointsToCode(url,code.row.slug))
    return fail('Enter a new web address that does not point back to this code.')
  const when = typeof at === 'string' ? Date.parse(at) : NaN
  if (!Number.isFinite(when) || new Date(when).toISOString() !== at || when <= Date.now())
    return fail('Choose a future date and time.')
  const limit = await spaceAllowanceVerdict(code.row.space_id, 'space_qr_scheduled_redirects', 0)
  const result = await runSwitch(code, {op:'schedule',target:url,at,cap:limit.enforced ? limit.allowance ?? 0 : null})
  if (result === 'full') return fail('All scheduled redirects on this plan are in use. Clear a pending switch or wait for one to finish.')
  if (result === 'invalid') return fail('Choose a time inside the active dates of this code.')
  return result === 'ok' ? ok() : fail('This switch could not be saved. Refresh the code details and check for competing changes.')
}

export async function clearCodeSwitch(id:string, version:string):Promise<ActionResult> {
  const code = await ownedCode(id)
  if (!code?.actor || typeof version !== 'string' || !version ||
      await runSwitch(code,{op:'clear',version}) !== 'ok') return fail('Refresh the details before trying again.')
  return ok()
}
