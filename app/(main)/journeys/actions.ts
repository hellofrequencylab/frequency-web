'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { checkFreeEnrol } from '@/lib/journeys/free-enrol-gate'
import { keepInTouchAfterJourney } from '@/lib/crm/free-program-consent'
import { journeyDeleteBlocker } from '@/lib/journeys/paid'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import {
  updatePlan,
  publishPlan,
  setPlanVisibility,
  setPlanStatus,
  setPlanOfficial,
  setPlanWindow,
  adoptPlan,
  leavePlan,
  forkPlan,
  duplicatePlan,
  planAuthorId,
  planMeta,
  beginVeraReview,
  applyVeraReview,
  deletePlan,
  normalizeJourneyMeeting,
  planSpaceId,
  setPlanSpace,
  getPlanById,
  planIsHouseProgram,
  setPlanRemixMode,
  type PlanVisibility,
  type PlanStatus,
  type PageWidgetConfig,
  type StoredVeraReview,
  type JourneyMeeting,
  type JourneyWriteResult,
  JOURNEY_WRITE_FAILED,
} from '@/lib/journey-plans'
import { getSeasonalQuests } from '@/lib/quests'
import { checkJourneyPublish } from '@/lib/journeys/publish-gate'
import { takeJourneyPublishSlot, takeJourneySeats } from '@/lib/journeys/capacity'
import { checkJourneyReadyToPublish } from '@/lib/journeys/publish-ready'
import { canEditJourney } from '@/lib/journeys/authoring'
import { normalizeJourneyCoverFocus } from '@/lib/journeys/header'
import { writeJourneyOutcomes } from '@/lib/journeys/outcomes'
import { mergePageLayout } from '@/lib/journeys/page-layout-merge'
import { isRemixMode } from '@/lib/journeys/remix-policy'
import { writeJourneyGuarantee } from '@/lib/journeys/guarantee'
import { writeJourneyFaq, type JourneyFaqItem } from '@/lib/journeys/faq'
import { reviewJourneyForLibrary } from '@/lib/ai/journey-review'
import { planJourneyEdits, type JourneyForEdit } from '@/lib/ai/journey-edit'
import type { FieldChange } from '@/lib/studio/kernel/redraw'
import { WRITING_COACHING_FALLBACK } from '@/lib/ai/writing-coaching'
import { getGlobalCapabilities } from '@/lib/core/load-capabilities'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { createAdminClient } from '@/lib/supabase/admin'
import { RASTER_IMAGE_MESSAGE, verifyRasterUpload } from '@/lib/storage/raster-image'
import type { Database } from '@/lib/database.types'

// Server actions for the Journeys builder (ADR-096). FormData-based so the builder works without
// client JS.
//
// ⚠️ THE "JOURNEYS CARRY NO PAYWALL" LINE THAT STOOD HERE IS RETIRED (ADR-1397, owner ruling
// 2026-09-17). Building, editing, publishing and forking are still free for everyone; what changed
// is that a Journey owned by a PAID Space may now carry a price, and the two adopt actions below
// check it. ADR-152 ("Quests and Journeys are FREE") still governs the Quest's own official
// Journeys, which carry no price and never will.

/** Caller must be able to EDIT this Journey: its author, a platform operator (admin.access), OR a
 *  manager of the Space it belongs to (team authoring — canEditJourney). Returns the caller's profile
 *  id, or null. One gate shared with the editor route so the console and the editor never drift. */
async function assertOwner(planId: string): Promise<string | null> {
  const profileId = await getMyProfileId()
  if (!profileId) return null
  return (await canEditJourney(planId, profileId)) ? profileId : null
}

const revalidateSlug = (formData: FormData) =>
  revalidatePath(`/journeys/${String(formData.get('slug') ?? '')}`)

// --- The library (free for everyone) --------------------------------------

export async function adoptPlanAction(formData: FormData) {
  const profileId = await getMyProfileId()
  if (!profileId) return
  const planId = String(formData.get('planId') ?? '')
  const meta = await planMeta(planId)
  if (!meta) return
  // You can adopt your own journey or any non-private one that a curator has not rejected (JRN-003).
  if (meta.author_id !== profileId && (meta.visibility === 'private' || meta.status === 'rejected')) return
  // 🔴 The free door refuses a priced Journey and a full one (ADR-1397). This action is a plain form
  // POST, so it is the check that matters -- hiding the button does nothing for anyone who knows the
  // endpoint is here.
  const gate = await checkFreeEnrol(planId, profileId, { isOwner: meta.author_id === profileId })
  if (!gate.ok) return
  // The last seat goes to one request: counted and written under one lock when the function is
  // installed (lib/journeys/capacity.ts). adoptPlan then finds the seat and writes the rest.
  if (!(await takeJourneySeats(planId, [profileId])).ok) return
  await adoptPlan(profileId, planId)
  // LIVE-2590: the one question on a Space's free Journey. Only a tick the person made, and only after
  // the join landed; the helper re-reads the Space and the enrolment rather than trusting the form.
  if (formData.get('keepInTouch') === 'yes' && meta.author_id !== profileId) {
    const slug = String(formData.get('slug') ?? '')
    await keepInTouchAfterJourney(planId, profileId, slug ? `/journeys/${slug}` : null)
  }
  revalidateSlug(formData)
}

/** JSON counterpart to adoptPlanAction: adopt a Journey by id (e.g. the author adopting their
 *  own on publish), which assigns the adopter all its practices. Same access rule — your own, or
 *  any non-private Journey. */
export async function adoptJourney(planId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Not allowed.')
  const meta = await planMeta(planId)
  if (!meta) return fail('Journey not found.')
  if (meta.author_id !== profileId && meta.visibility === 'private') return fail('Not allowed.')
  if (meta.author_id !== profileId && meta.status === 'rejected') return fail('This Journey is being revised. Check back soon.')
  // The same gate as the FormData twin: one rule, both doors (ADR-1397). This one can say why.
  const gate = await checkFreeEnrol(planId, profileId, { isOwner: meta.author_id === profileId })
  if (!gate.ok) return fail(gate.error)
  const seat = await takeJourneySeats(planId, [profileId])
  if (!seat.ok) return fail(seat.error)
  await adoptPlan(profileId, planId)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Leave a Journey you are taking: deactivates the plan adoption, removes your unfinished
 *  enrollment (solo or Run), and retires the journey-sourced practice rows it wrote (your
 *  SELF-adopted practices are untouched). Self-scoped — the only profile it can touch is the
 *  caller's own.
 *  A host of a LIVE Run of this plan cannot leave it out from under their cohort: the run's
 *  meter and anchor enumerate enrollments, so the host leaves by ending the Run instead. */
export async function leaveJourneyAction(planId: string): Promise<ActionResult> {
  const profileId = await getMyProfileId()
  if (!profileId) return fail('Not allowed.')
  if (!planId) return fail('Journey not found.')
  const { getMemberRunForPlan } = await import('@/lib/journeys/runs')
  const run = await getMemberRunForPlan(profileId, planId)
  if (run && run.hostId === profileId && run.status === 'active') {
    return fail('You host this Run. End the Run first, then leave.')
  }
  await leavePlan(profileId, planId)
  revalidatePath('/journeys', 'layout')
  revalidatePath('/practices')
  return ok()
}

export async function forkPlanAction(formData: FormData) {
  const profileId = await getMyProfileId()
  if (!profileId) return
  const planId = String(formData.get('planId') ?? '')
  const fork = await forkPlan(profileId, planId)
  if (fork) redirect(`/journeys/${fork.slug}`)
}

/** Duplicate one of your OWN Journeys (owner-or-admin) into a fresh private draft, full v2
 *  structure + settings copied. Returns the copy's slug so the management space can open its
 *  editor. JSON action for the "Your Journeys" workspace (the FormData forkPlanAction is the
 *  legacy public-remix path). */
export async function duplicateJourney(planId: string): Promise<ActionResult<{ slug: string }>> {
  const profileId = await assertOwner(planId)
  if (!profileId) return fail('Not allowed.')
  const dup = await duplicatePlan(profileId, planId)
  if (!dup) return fail('Could not duplicate this journey.')
  revalidatePath('/journeys/mine')
  revalidatePath('/journeys', 'layout')
  return ok({ slug: dup.slug })
}

/**
 * Upload a Journey cover image SERVER-SIDE through the service-role admin client (ADR-246), so it
 * never depends on a live browser Storage session token reaching Storage — the fragile browser path
 * that returned "new row violates row-level security policy" on the `event-media` bucket. Mirrors
 * uploadSpaceImage: gated on editing the Journey (assertOwner = author / operator / Space manager),
 * scoped to the Journey (so co-managers can set the cover too), returns the public URL for the
 * ImageUpload control. Validates type + size before the write.
 */
export async function uploadJourneyCover(
  planId: string,
  formData: FormData,
): Promise<{ url: string } | { error: string }> {
  if (!(await assertOwner(planId))) return { error: 'Not allowed.' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'Choose an image file.' }
  if (file.size > 10 * 1024 * 1024) return { error: 'Image must be under 10 MB.' }

  const admin = createAdminClient()
  // Raster only, type read from the bytes, extension from that type (SCAN-1217).
  const verified = await verifyRasterUpload(file)
  if (!verified) return { error: RASTER_IMAGE_MESSAGE }
  const path = `journeys/${planId}/covers/${Date.now()}-${Math.round(Math.random() * 1e6).toString(36)}.${verified.ext}`
  const { error } = await admin.storage
    .from('event-media')
    .upload(path, verified.bytes, { contentType: verified.type, upsert: true })
  if (error) {
    // The Storage detail (bucket policy, object name, size limit) stays server-side; the author
    // gets a sentence they can act on.
    console.error('[uploadJourneyCover] event-media upload failed', {
      message: error.message,
      planId,
      path,
      bytes: file.size,
    })
    return { error: 'That image did not upload. Try again, or pick a different file.' }
  }
  return { url: admin.storage.from('event-media').getPublicUrl(path).data.publicUrl }
}

// --- Reassign owner (personal <-> a Space you run) -------------------------
// A Journey belongs to its AUTHOR personally (space_id = the root space) or to a SPACE (space_id =
// that Space), which decides where it shows and whose plan the free-vs-paid publish lever reads. The
// same person can move their own Journey between the two: keep it on their personal account as the
// creator, or hand it to a Space they run so it lives on that Space's page + manager.

/** A place a Journey can be assigned to: the caller's personal account, or a Space they run. */
export interface JourneyOwnerTarget {
  /** 'personal' (the root space) or a Space id. */
  id: string
  label: string
  kind: 'personal' | 'space'
}

/**
 * The owner targets for a Journey: where it lives now, and every place the caller may move it —
 * their personal account plus each Space they own/admin (listOperatedSpaces). Owner-gated
 * (assertOwner: author / operator / a manager of the current Space). Lazy-loaded by the manage card
 * so the pages stay dumb.
 */
export async function listJourneyOwnerTargets(
  planId: string,
): Promise<ActionResult<{ current: string; targets: JourneyOwnerTarget[] }>> {
  const profileId = await assertOwner(planId)
  if (!profileId) return fail('Not allowed.')
  const [spaceId, root, spaces] = await Promise.all([
    planSpaceId(planId),
    loadRootSpaceId(),
    listOperatedSpaces(profileId),
  ])
  const current = !spaceId || spaceId === root ? 'personal' : spaceId
  const targets: JourneyOwnerTarget[] = [
    { id: 'personal', label: 'Your personal account', kind: 'personal' },
    ...spaces.map((s) => ({ id: s.id, label: s.name, kind: 'space' as const })),
  ]
  return ok({ current, targets })
}

/**
 * Move a Journey between the caller's personal account and a Space they run. `target` is 'personal'
 * (the root space) or a Space id. Gated: the caller must be able to edit the Journey (assertOwner);
 * pulling it to personal requires the author (or an operator); handing it to a Space requires the
 * caller to operate that Space (operatesSpace). Re-checks server-side; the client is never trusted.
 */
export async function reassignJourneyOwner(
  planId: string,
  target: string,
): Promise<ActionResult> {
  const profileId = await assertOwner(planId)
  if (!profileId) return fail('Not allowed.')
  const root = await loadRootSpaceId()
  if (!root) return fail('Could not resolve your account. Try again in a moment.')

  // Build the server-side ALLOW-LIST of destinations this caller may move the Journey to, then require
  // the requested `target` to be one of them. The tainted client value never decides WHICH check runs;
  // it is only looked up in a set derived entirely from the caller's real authority (the author/operator
  // rule for 'personal', the operated Spaces for a hand-off), which resolves the destination space id.
  const [author, isAdmin, operated] = await Promise.all([
    planAuthorId(planId),
    getGlobalCapabilities().then((c) => c.has('admin.access')),
    listOperatedSpaces(profileId),
  ])
  const allowed = new Map<string, string>() // target key -> resolved space id
  // Pulling a Journey onto a personal account makes it the author's own, so only the author (or an
  // operator) may do that; a Space admin can't quietly hand a teammate's Journey to themselves.
  if (author === profileId || isAdmin) allowed.set('personal', root)
  // Handing it to a Space requires the caller to actually run that Space (owner / active admin).
  for (const s of operated) allowed.set(s.id, s.id)

  const targetSpaceId = allowed.get(target)
  if (targetSpaceId === undefined) return fail('You cannot move this journey there.')

  // JRN-008: a Journey on sale is sold by its Space (the product's owner_space_id), and a personal
  // Journey cannot be sold at all, so moving it would leave sales paying the old Space. It must
  // come off sale first. Moving to the Space it is already in changes nothing.
  const admin = createAdminClient()
  const [{ data: current }, { data: liveOffers, error: offerError }] = await Promise.all([
    admin.from('journey_plans').select('space_id').eq('id', planId).maybeSingle(),
    admin.from('commerce_products').select('id').eq('journey_plan_id', planId).neq('status', 'archived').limit(1),
  ])
  if ((current as { space_id: string | null } | null)?.space_id === targetSpaceId) return ok()
  if (offerError) return fail('Could not check whether this Journey is on sale. Try again.')
  if ((liveOffers ?? []).length > 0) return fail('This Journey is on sale. Take it off sale first, then move it.')

  const moved = await setPlanSpace(planId, targetSpaceId)
  if (!moved.ok) return fail(moved.error)
  revalidatePath('/journeys/mine')
  revalidatePath('/journeys', 'layout')
  return ok()
}

// --- Studio (client builder) actions — JSON args, return ActionResult ---------
// These power the interactive Studio window (components/studio/journey). The
// FormData actions above stay as the no-JS fallback. Ownership + Crew gating are
// re-checked here (the client is never trusted).

export async function saveJourneyMeta(
  planId: string,
  patch: {
    title?: string
    summary?: string | null
    intro?: string | null
    emoji?: string | null
    accent?: string | null
    coverImage?: string | null
    logoImage?: string | null
    headerOverlayStyle?: string | null
    headerOverlayColor?: string | null
  },
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const saved = await updatePlan(planId, patch)
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Authored "What you'll learn" list (LIVE-393). Stored on the story widget's settings so
 *  Advanced layout saves keep it. Empty list hides the visitor block. */
export async function setJourneyOutcomes(planId: string, outcomes: string[]): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const { data } = await admin.from('journey_plans').select('page_config').eq('id', planId).maybeSingle()
  if (!data) return fail('That Journey is gone.')
  const stored = (data as { page_config: PageWidgetConfig[] | null }).page_config
  const saved = await updatePlan(planId, { pageConfig: writeJourneyOutcomes(stored, outcomes) })
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** The authored refund promise (LIVE-395). Stored on the story widget's settings beside the
 *  outcomes list, so Advanced layout saves keep it. An empty string clears it, and a Journey
 *  with no guarantee renders no guarantee block. */
export async function setJourneyGuarantee(planId: string, guarantee: string): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const { data } = await admin.from('journey_plans').select('page_config').eq('id', planId).maybeSingle()
  if (!data) return fail('That Journey is gone.')
  const stored = (data as { page_config: PageWidgetConfig[] | null }).page_config
  const saved = await updatePlan(planId, { pageConfig: writeJourneyGuarantee(stored, guarantee) })
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** The authored questions (LIVE-394). Stored on the story widget's settings beside the outcomes
 *  and the guarantee, so Advanced layout saves keep them. An empty list clears the key, and a
 *  Journey with no authored questions falls back to the generic set on every visitor face. */
export async function setJourneyFaq(planId: string, faq: JourneyFaqItem[]): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const { data } = await admin.from('journey_plans').select('page_config').eq('id', planId).maybeSingle()
  if (!data) return fail('That Journey is gone.')
  const stored = (data as { page_config: PageWidgetConfig[] | null }).page_config
  const saved = await updatePlan(planId, { pageConfig: writeJourneyFaq(stored, faq) })
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Discovery + delivery attributes (ADR-302 settings expansion): difficulty, category + tags,
 *  daily time, and an optional enrollment cap. New columns (migration 20260630000000) aren't in the
 *  generated types yet, so this uses the untyped admin handle (the repo convention). */
export async function setJourneyAttributes(
  planId: string,
  patch: {
    difficulty?: string | null
    category?: string | null
    tags?: string[]
    dailyMinutes?: number | null
    enrollCap?: number | null
    spaceTierId?: string | null
  },
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const update: Record<string, unknown> = {}
  if (patch.difficulty !== undefined) update.difficulty = patch.difficulty?.trim() ? patch.difficulty.trim().slice(0, 40) : null
  if (patch.category !== undefined) update.category = patch.category?.trim() ? patch.category.trim().slice(0, 60) : null
  if (patch.tags !== undefined) update.tags = patch.tags.map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 12)
  if (patch.dailyMinutes !== undefined) update.daily_minutes = patch.dailyMinutes && patch.dailyMinutes > 0 ? Math.min(600, Math.floor(patch.dailyMinutes)) : null
  if (patch.enrollCap !== undefined) update.enroll_cap = patch.enrollCap && patch.enrollCap > 0 ? Math.min(100000, Math.floor(patch.enrollCap)) : null
  if (patch.spaceTierId !== undefined) {
    if (!patch.spaceTierId) {
      update.space_tier_id = null
    } else {
      const spaceId = await planSpaceId(planId)
      const root = await loadRootSpaceId()
      if (!spaceId || spaceId === root) {
        return fail('Attach this Journey to a Space first, then pick a membership.')
      }
      const { listMembershipTiers } = await import('@/lib/spaces/memberships')
      const tiers = await listMembershipTiers(spaceId)
      if (!tiers.some((t) => t.id === patch.spaceTierId)) {
        return fail('That membership is not one of this Space.')
      }
      update.space_tier_id = patch.spaceTierId
    }
  }
  // New columns (migration 20260630000000) aren't in the generated types yet — cast the payload.
  if (Object.keys(update).length) {
    // JRN-007: a failed write is reported, never answered with ok().
    const { error } = await admin.from('journey_plans').update(update as unknown as Database['public']['Tables']['journey_plans']['Update']).eq('id', planId)
    if (error) return fail('Could not save that. Try again.')
  }
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Meeting and format section (ADR-302, owner's item 13): how a Circle gathers around the Journey —
 *  virtual/in-person/hybrid, when it meets, where, a join link, and any other details. Sanitized +
 *  bounded through normalizeJourneyMeeting (one source of truth with the learn page). The `meeting`
 *  jsonb column is `Json` in the generated types, so cast the payload (ADR-246), never the admin
 *  client. */
export async function setJourneyMeeting(
  planId: string,
  meeting: JourneyMeeting,
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const payload = { meeting: normalizeJourneyMeeting(meeting) }
  const { error } = await admin.from('journey_plans').update(payload as unknown as Database['public']['Tables']['journey_plans']['Update']).eq('id', planId)
  if (error) return fail('Could not save that. Try again.')
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Header focal point (the cover's `object-position`): where the cover banner sits inside its cropped
 *  hero window. Written to the dedicated `journey_plans.cover_focus` column, normalized to null for the
 *  centered default so the column stays sparse. Owner-gated (assertOwner). The column is newer than the
 *  generated types, so the payload is cast (ADR-246), never the admin client — mirrors setJourneyMeeting. */
export async function setJourneyHeaderFocus(planId: string, focus: string): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const payload = { cover_focus: normalizeJourneyCoverFocus(focus) }
  const { error } = await admin.from('journey_plans').update(payload as unknown as Database['public']['Tables']['journey_plans']['Update']).eq('id', planId)
  if (error) return fail('Could not save that. Try again.')
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** A lightweight Event row for the Meeting section's link/picker: enough to choose one and to
 *  show the currently-linked event (its title + when). The `events` table carries newer columns
 *  than the generated types, so reads go through the untyped admin handle (repo convention; see
 *  app/(main)/events/page.tsx). */
export interface JourneyEventOption {
  id: string
  title: string
  slug: string
  startsAt: string | null
}

/** List the caller's own (hosted) upcoming + recent events to LINK to a Journey's meeting
 *  (ADR-302, owner's item 14). Owner-gated through assertOwner: only the Journey's author (or an
 *  operator) may read the picker, and the events are scoped to that same caller as host. Cancelled
 *  events are excluded; soonest-first, capped. */
export async function listMyJourneyEvents(
  planId: string,
): Promise<ActionResult<{ events: JourneyEventOption[] }>> {
  const profileId = await assertOwner(planId)
  if (!profileId) return fail('Not allowed.')
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('id, title, slug, starts_at, is_cancelled')
    .eq('host_id', profileId)
    .eq('is_cancelled', false)
    .order('starts_at', { ascending: false })
    .limit(50)
  const rows = (data as { id: string; title: string; slug: string; starts_at: string | null }[] | null) ?? []
  return ok({ events: rows.map((e) => ({ id: e.id, title: e.title, slug: e.slug, startsAt: e.starts_at })) })
}

/** Resolve a single linked Event for the Meeting section's linked-event chip (title + when +
 *  slug to open it). Owner-gated. Returns null when the event is gone (so the chip can show a
 *  graceful "linked event unavailable" and let the author unlink). */
export async function getJourneyMeetingEvent(
  planId: string,
  eventId: string,
): Promise<ActionResult<{ event: JourneyEventOption | null }>> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  if (!eventId) return ok({ event: null })
  const admin = createAdminClient()
  const { data } = await admin
    .from('events')
    .select('id, title, slug, starts_at')
    .eq('id', eventId)
    .maybeSingle()
  const e = data as { id: string; title: string; slug: string; starts_at: string | null } | null
  return ok({ event: e ? { id: e.id, title: e.title, slug: e.slug, startsAt: e.starts_at } : null })
}

/** The launch surface path for a Journey (ADR-840), or null when its slug cannot be resolved.
 *  Navigation only: it never gates anything and never blocks a publish. */
async function launchPathFor(planId: string): Promise<string | null> {
  try {
    const { data } = await createAdminClient()
      .from('journey_plans')
      .select('slug')
      .eq('id', planId)
      .maybeSingle()
    const slug = (data as { slug: string } | null)?.slug
    return slug ? `/journeys/${slug}/launch` : null
  } catch {
    return null
  }
}

/**
 * Set visibility + drive the review workflow (docs/JOURNEYS.md §11–§12) and, on publish,
 * run Vera's rank quality gate (ADR-Quest "Gate + coach").
 *
 * Public = publish to the community library (free; stamps published_at):
 *  - a member-built Journey goes to `status='pending'` (Guide+ moderation backlog),
 *  - a Guide/Mentor's own Journey auto-approves (`status='approved'`),
 *  - and SEPARATELY Vera reviews it for RANK eligibility: only a Vera-approved Journey
 *    becomes `ranked_eligible` (finishing it can count toward season rank). Publishing is
 *    never blocked — a failed/over-budget/disabled review still ships the Journey to the
 *    library, just not ranked-eligible (fail-closed). The verdict + coaching come back so
 *    the builder can show "added to the ranked library" or Vera's notes to fix.
 * Private/Unlisted just sets visibility (no status change, eligibility untouched).
 *
 * Returns the resolved moderation state + Vera's review so the builder can show the right
 * celebration ("live" vs "in review") and the rank-eligibility coaching.
 *
 * NAVIGATION (ADR-840): it also returns `next`, WHERE THE PUBLISHER SHOULD LAND. A Journey that
 * just went live goes to its launch surface (/journeys/<slug>/launch) — publishing is the start of
 * the launch, not the end of the build — and unpublishing back to a draft returns null (stay put).
 * This is the one place that decision is made, so every publish button lands the same way; it is
 * navigation only and changes nothing about the gate above it.
 */
export async function setJourneyVisibility(
  planId: string,
  visibility: PlanVisibility,
): Promise<ActionResult<{ status: PlanStatus; review: StoredVeraReview | null; reviewError?: string; next: string | null }>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Not allowed.')
  // The author, a platform operator (admin.access), or a manager of the owning Space (team
  // authoring) — the same gate assertOwner + the editor route grant, so a Space's editors can
  // publish/unpublish the Space's Journeys, not only their original author.
  if (!(await canEditJourney(planId, caller.id))) return fail('Not allowed.')

  // Free-vs-paid publish lever (the Journey upsell): a free owner publishes one Journey, and the
  // public library is paid-only. Space-owned Journeys read the Space plan; personal ones read the
  // author's tier. Going back to a private draft is always allowed. (checkJourneyPublish fail-opens
  // on an unresolved row, so this never blocks an operator's legitimate edit by accident.)
  const gate = await checkJourneyPublish(planId, visibility)
  if (!gate.ok) return fail(gate.message ?? 'That is a paid feature.')

  // JRN-005: the guide's Ready checklist (a real name, phases with steps), enforced here so every
  // publish door agrees. Going back to a private draft never needs it.
  if (visibility !== 'private') {
    const ready = await checkJourneyReadyToPublish(createAdminClient(), planId)
    if (!ready.ok) return fail(ready.error)
    // The check above counted and answered; two publishers can both be told yes. This takes the
    // place and makes the Journey live in one locked call, so the last place goes to one of them
    // (lib/journeys/capacity.ts). Last of the checks, so a Journey that is not ready takes no place.
    const slot = await takeJourneyPublishSlot(planId, visibility)
    if (!slot.ok) return fail(slot.message)
  }

  if (visibility === 'public') {
    const published = await publishPlan(planId)
    if (!published.ok) return fail(published.error)
    // Mentor+ (guide/mentor) auto-approve moderation; everyone else enters the queue.
    const status: PlanStatus = canMakeOfficial(caller.community_role) ? 'approved' : 'pending'
    const moderated = await setPlanStatus(planId, status)
    if (!moderated.ok) return fail(moderated.error)
    // Vera's rank gate. Best-effort: it never throws (fail-closed verdicts), and we persist
    // the result through the admin client (members can't self-approve). A failed review must
    // not block publishing — the Journey is already live above.
    const review = published.official ? null : await runVeraGate(planId, caller.id)
    revalidatePath('/journeys', 'layout')
    revalidatePath('/discover/journeys', 'layout')
    return ok({
      status,
      review,
      ...(!published.official && !review ? { reviewError: REVIEW_UNCONFIRMED } : {}),
      next: await launchPathFor(planId),
    })
  }

  const hidden = await setPlanVisibility(planId, visibility)
  if (!hidden.ok) return fail(hidden.error)
  revalidatePath('/journeys', 'layout')
  revalidatePath('/discover/journeys', 'layout')
  // Unlisted is still published (shared by link), so it launches too; private is a step back to the
  // draft, where the publisher stays where they were.
  const next = visibility === 'unlisted' ? await launchPathFor(planId) : null
  return ok({ status: 'draft', review: null, next })
}

/** Delete a Journey. The author OR an operator (admin.access) may delete — same owner-or-admin
 *  gate as every other editor action (assertOwner). Mirrors the admin library delete, but lets
 *  the author remove their own Journey straight from the editor. */
export async function deleteJourney(planId: string): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const blocked = await journeyDeleteBlocker(planId)
  if (blocked) return fail(blocked)
  const deleted = await deletePlan(planId)
  if (!deleted.ok) return fail(deleted.error)
  revalidatePath('/journeys', 'layout')
  revalidatePath('/discover/journeys', 'layout')
  return ok()
}

const REVIEW_UNCONFIRMED = 'Vera could not confirm the rank review. Refresh and try again.'

export async function submitJourneyForReview(
  planId: string,
): Promise<ActionResult<{ review: StoredVeraReview }>> {
  const ownerId = await assertOwner(planId)
  if (!ownerId) return fail('Not allowed.')
  const review = await runVeraGate(planId, ownerId)
  revalidatePath('/journeys', 'layout')
  revalidatePath('/discover/journeys', 'layout')
  return review ? ok({ review }) : fail(REVIEW_UNCONFIRMED)
}

/** Both publish and resubmit use this gate. The server owns the verdict. Only
 *  report it to the author once the matching row has acknowledged the write. */
async function runVeraGate(planId: string, actorId: string): Promise<StoredVeraReview | null> {
  try {
    if (await assertOwner(planId) !== actorId) return null
    const ticket = await beginVeraReview(planId)
    if (!ticket) return null
    const review = await reviewJourneyForLibrary(planId, actorId)
    if (await assertOwner(planId) !== actorId) return null
    const saved = await applyVeraReview(planId, review, ticket)
    return saved.ok ? review : null
  } catch {
    // An unavailable rank check must never turn a completed publish into a failure.
    return null
  }
}

// --- New editor sections (docs/JOURNEYS.md §11) — all autosaved, JSON args -----
// These extend the Studio builder with completion rules, rewards, the page-layout
// widget config, the publishing review workflow, and the official program. Each
// re-checks ownership (the client is never trusted); the official actions also
// re-check the community role (only Guide/Mentor may flag a Journey official).

/** True for the roles that may flag a Journey official + auto-approve on publish
 *  (docs/JOURNEYS.md §12: `community_role IN ('guide','mentor')`). */
function canMakeOfficial(role: string): boolean {
  return role === 'guide' || role === 'mentor'
}

/** Rewards section: completion Gems (10–100, clamped in updatePlan). */
export async function setJourneyRewards(
  planId: string,
  completionGems: number,
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const saved = await updatePlan(planId, { completionGems })
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Delivery section (ADR-252): the completion certificate + the Run phase-drip interval. */
export async function setJourneyDelivery(
  planId: string,
  patch: { certificateEnabled?: boolean; dripIntervalDays?: number; ongoing?: boolean; sequential?: boolean },
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const saved = await updatePlan(planId, patch)
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** The owner's remix switch (JRN-035, owner 2026-12-01): open (copy everything), outline only, or
 *  closed. An empty value puts it back to the default for its kind (free open, paid closed). Core
 *  Courses and Frequency's own Journeys are never remixed, so the switch refuses them. */
export async function setJourneyRemixMode(planId: string, mode: string): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const loaded = await getPlanById(planId)
  if (!loaded) return fail('That Journey is gone.')
  if (await planIsHouseProgram(loaded.plan)) return fail('Frequency\'s Core Courses are never remixed.')
  if (mode !== '' && !isRemixMode(mode)) return fail('Pick how this Journey can be remixed.')
  const saved = await setPlanRemixMode(planId, mode === '' ? null : mode)
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/** Page-layout section: the ordered widget toggle/reorder config. JRN-001: the client sends only
 *  the widgets it lists, as `{ id, enabled }`, so the save is MERGED onto the stored config
 *  (mergePageLayout): story settings (outcomes, guarantee, FAQ) and the wizard row survive it. */
export async function setJourneyPageConfig(
  planId: string,
  pageConfig: PageWidgetConfig[] | null,
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Not allowed.')
  const admin = createAdminClient()
  const { data, error } = await admin.from('journey_plans').select('page_config').eq('id', planId).maybeSingle()
  if (error) return fail('Could not save the layout. Try again.')
  if (!data) return fail('That Journey is gone.')
  const stored = (data as { page_config: PageWidgetConfig[] | null }).page_config
  const saved = await updatePlan(planId, { pageConfig: mergePageLayout(stored, pageConfig) })
  if (!saved.ok) return fail(saved.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/**
 * Official section (Guide/Mentor only): toggle the official flag + link a Seasonal
 * Quest. Re-checks the community role server-side — a member calling this is denied
 * even if the toggle somehow rendered.
 */
export async function setJourneyOfficial(
  planId: string,
  opts: { official: boolean; questId?: string | null },
): Promise<ActionResult> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Not allowed.')
  const author = await planAuthorId(planId)
  if (!author || author !== caller.id) return fail('Not allowed.')
  if (!canMakeOfficial(caller.community_role)) return fail('Only Guides and Mentors can flag a Journey official.')
  const flagged = await setPlanOfficial(planId, opts)
  if (!flagged.ok) return fail(flagged.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/**
 * Quest play-window (Guide/Mentor only): the ~4-week span that sequences a season's
 * Journeys (weeks 1-4 / 5-8 / 9-12). Either bound may be null (always-open / no-close).
 * Same role gate as setJourneyOfficial — the window is a Quest-Journey concern. The
 * lib layer normalizes the dates and drops an inverted span.
 */
export async function setJourneyWindow(
  planId: string,
  opts: { startsAt?: string | null; endsAt?: string | null },
): Promise<ActionResult> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Not allowed.')
  const author = await planAuthorId(planId)
  if (!author || author !== caller.id) return fail('Not allowed.')
  if (!canMakeOfficial(caller.community_role)) return fail('Only Guides and Mentors can set a play window.')
  const windowed = await setPlanWindow(planId, opts)
  if (!windowed.ok) return fail(windowed.error)
  revalidatePath('/journeys', 'layout')
  return ok()
}

/**
 * Lazy context for the builder's role-gated Official section, fetched on mount so
 * the editor works even before the page passes the new props. Returns whether the
 * caller may make a Journey official + the assignable Quests. Owner-checked.
 * The plan's current official/quest/status come from the builder's own props.
 */
export async function loadJourneyOfficialContext(
  planId: string,
): Promise<ActionResult<{
  canMakeOfficial: boolean
  quests: { id: string; name: string; emoji: string | null }[]
}>> {
  const caller = await getCallerProfile()
  if (!caller) return fail('Not allowed.')
  const author = await planAuthorId(planId)
  if (!author || author !== caller.id) return fail('Not allowed.')
  const allowed = canMakeOfficial(caller.community_role)
  const quests = allowed
    ? (await getSeasonalQuests()).map((q) => ({ id: q.id, name: q.name, emoji: q.emoji }))
    : []
  return ok({ canMakeOfficial: allowed, quests })
}

// ── Edit re-entry: the redraw (ADR-450 §2 · ADR-994 · ADR-996) ────────────────────────────────
//
// The Guided section of a Journey's Inspector rail: the Spark's three dials (mood · directions ·
// lock) run over the LIVE Journey. Same four steps as every other entity (see
// lib/studio/kernel/redraw.ts): resolve the pins, DELETE them from the patch, diff what is left,
// write only what moved.
//
// THE JOURNEY IS THE ONE THAT GENUINELY DIFFERS, in two ways worth naming:
//
//   1. Vera's Journey editor returns OPERATIONS over a block tree, not a flat patch. A redraw
//      consumes exactly two of them: `identity` (the name, the promise, the overview) and
//      `phase` (a week's focus). `add_practice`, `practice`, and `remove` are IGNORED here on
//      purpose. "Draft it again" re-words a Journey; it does not silently restructure the
//      practices an author placed, and an author who wants that has the editor's own Vera box.
//   2. The weekly ARC is a repeated collection spread over `journey_plan_items` rows, so it
//      diffs as ONE path (`arc`, the manifest's own repeat) and writes as N row updates. That is
//      also what makes the `arc` pin real: the kernel resolves a repeat's section to its
//      collection path (ADR-996) and deletes it like any other field.

/** One week of the arc, as the redraw reads and writes it. */
interface JourneyWeek {
  id: string
  title: string
  focus: string
}

/** The manifest paths a Journey redraw may touch. */

/** The arc as one readable block, so a week that moved shows up in the diff beside the plain
 *  fields instead of being invisible. Plain text, no dashes (voice canon). */
/** What one Journey redraw did: what moved, what the pins held, and the previous values of
 *  exactly the changed paths (feed straight back to restoreJourneyAction to undo). */
export interface JourneyRedrawResult {
  questions?: string[]
  changes: FieldChange[]
  kept: string[]
  before: JourneyRedrawState
}

/** The subset of a Journey a redraw can put back. Only the paths that actually moved are set. */
export interface JourneyRedrawState {
  title?: string
  summary?: string
  intro?: string
  arc?: JourneyWeek[]
}

type BlockUpdate = Database['public']['Tables']['journey_plan_items']['Update']

/** Load what the redraw reads: the plan's identity fields and its ordered Phase rows. */
async function journeyRedrawState(planId: string): Promise<{
  slug: string
  title: string
  summary: string
  intro: string
  weeks: JourneyWeek[]
  practiceLines: { phaseId: string; id: string; title: string; body: string }[]
} | null> {
  const admin = createAdminClient()
  const { data: planRow } = await admin
    .from('journey_plans')
    .select('id, slug, title, summary, intro')
    .eq('id', planId)
    .maybeSingle()
  const plan = planRow as { slug: string; title: string | null; summary: string | null; intro: string | null } | null
  if (!plan) return null

  const { data: itemRows } = await admin
    .from('journey_plan_items')
    .select('id, title, body, block_type, parent_id, sort_order')
    .eq('plan_id', planId)
    .order('sort_order', { ascending: true })
  const items = (itemRows ?? []) as {
    id: string
    title: string | null
    body: string | null
    block_type: string | null
    parent_id: string | null
  }[]

  const weeks = items
    .filter((b) => b.block_type === 'phase' && b.parent_id === null)
    .map((b) => ({ id: b.id, title: b.title ?? '', focus: b.body ?? '' }))
  const phaseIds = new Set(weeks.map((w) => w.id))
  const practiceLines = items
    .filter((b) => b.parent_id !== null && phaseIds.has(b.parent_id) && b.block_type !== 'module')
    .map((b) => ({ phaseId: b.parent_id as string, id: b.id, title: b.title ?? '', body: b.body ?? '' }))

  return {
    slug: plan.slug,
    title: plan.title ?? '',
    summary: plan.summary ?? '',
    intro: plan.intro ?? '',
    weeks,
    practiceLines,
  }
}

/** Write a redraw (or an undo) back: the identity fields on the plan row, the arc as one row
 *  update per week. ONE writer for both directions, so an undo can only restore paths a redraw
 *  was allowed to touch. */
async function writeJourneyRedraw(planId: string, state: JourneyRedrawState): Promise<JourneyWriteResult> {
  const meta: { title?: string; summary?: string | null; intro?: string | null } = {}
  if (state.title !== undefined) meta.title = state.title
  if (state.summary !== undefined) meta.summary = state.summary
  if (state.intro !== undefined) meta.intro = state.intro
  if (Object.keys(meta).length) {
    const saved = await updatePlan(planId, meta)
    if (!saved.ok) return saved
  }

  if (state.arc?.length) {
    const admin = createAdminClient()
    for (const week of state.arc) {
      const update: BlockUpdate = { title: week.title.slice(0, 200), body: week.focus.slice(0, 2000) || null }
      // 2026-09-05 (scan2 L5-13): each week write reads its { error }; the first refusal is returned.
      const { error } = await admin.from('journey_plan_items').update(update).eq('id', week.id).eq('plan_id', planId)
      if (error) return { ok: false, error: JOURNEY_WRITE_FAILED }
    }
  }
  return { ok: true }
}

/** Re-steer a Journey that already exists: pick a mood, say how to approach it, pin what to
 *  keep, and draft it again. Owner-gated (assertOwner, the same gate the editor uses), and every
 *  pinned path is deleted from the patch before anything is compared or written. */
export async function redrawJourneyAction(
  planId: string,
  input: { mood?: string | null; directions?: string | null; locked?: readonly string[] },
): Promise<ActionResult<JourneyRedrawResult>> {
  const profileId = await assertOwner(planId)
  if (!profileId) return fail('Only the author can edit this journey.')
  const state = await journeyRedrawState(planId)
  if (!state) return fail('Journey not found.')

  const journey: JourneyForEdit = {
    title: state.title,
    subtitle: state.summary,
    intro: state.intro,
    phases: state.weeks.map((w) => ({
      id: w.id,
      title: w.title,
      focus: w.focus,
      practices: state.practiceLines
        .filter((p) => p.phaseId === w.id)
        .map((p) => ({ id: p.id, pillar: 'practice', title: p.title, body: p.body })),
    })),
  }

  const result = await planJourneyEdits({ request: input.directions ?? 'Which details would make this Journey clearer?', journey, profileId })
  return ok({ changes: [], kept: [], before: {}, questions: result?.questions ?? [...WRITING_COACHING_FALLBACK] })
}

/** Put it back: write the pre-redraw values the diff handed the rail, through the same writer. */
export async function restoreJourneyAction(
  planId: string,
  before: JourneyRedrawState,
): Promise<ActionResult> {
  if (!(await assertOwner(planId))) return fail('Only the author can edit this journey.')
  const state = await journeyRedrawState(planId)
  if (!state) return fail('Journey not found.')
  const known = new Set(state.weeks.map((w) => w.id))
  const restored = await writeJourneyRedraw(planId, {
    ...(typeof before.title === 'string' ? { title: before.title } : {}),
    ...(typeof before.summary === 'string' ? { summary: before.summary } : {}),
    ...(typeof before.intro === 'string' ? { intro: before.intro } : {}),
    // Only weeks that still belong to THIS plan; a stale or forged id can never write a row.
    ...(Array.isArray(before.arc) ? { arc: before.arc.filter((w) => known.has(w.id)) } : {}),
  })
  if (!restored.ok) return fail(restored.error)
  revalidatePath('/journeys', 'layout')
  revalidatePath(`/journeys/${state.slug}`)
  return ok()
}
