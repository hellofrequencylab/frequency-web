'use server'

import { safeWritingQuestions } from '@/lib/ai/writing-questions'

// SPACE PROFILE LAYOUT action (Epic 1.7, S3 block-picker editor). The one server action the profile
// layout editor (/spaces/<slug>/settings/profile) calls to persist the operator's block-picker edits:
// the ordered list of profile sections + which are hidden. The SERVER is the authority:
//   1. Resolve the Space by id and the caller (getCallerProfile).
//   2. Gate on resolveSpaceManageAccess(...).canManage — FAIL-CLOSED. A staff janitor's read-only
//      preview (staffViewing) is NOT canManage, so the write is refused for everyone but an editor+.
//   3. VALIDATE the client layout down to known ProfileBlockIds only (never trust the wire).
//   4. Merge into spaces.preferences.profileLayout through the untyped admin client (ADR-246: the
//      `preferences` jsonb column is not in the generated types), preserving every other preferences
//      key, then revalidate the profile + its staff preview so the saved order shows immediately.
//
// The saved blob is fail-safe on READ (lib/spaces/profile-layout.ts parseSavedProfileLayout), so a
// partial / stale write never breaks a render; this action keeps it clean on WRITE. No em dashes
// (owner copy, CONTENT-VOICE).

import { revalidatePath } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { saveSpaceProfileDraft } from '@/lib/spaces/profile-draft-write'
import { resolveSpaceManageAccess } from '@/lib/spaces/entitlements'
import { profileBlockById, type ProfileBlockId } from '@/lib/entity-blocks/space-profile'
import { sanitizeEntityLayout, type EntityLayout } from '@/lib/entity-blocks/layout'
import { hasNativeNodeStorage, legacySpaceLayoutWriteError } from '@/lib/entity-blocks/legacy-write-guard'
import { sanitizeNodeLayout } from '@/lib/entity-blocks/node-ops'
import { renderPathEnabled } from '@/lib/platform-flags'
import { layoutRendersSame } from '@/lib/entity-blocks/layout-equal'
import { takeAboutBody, takeStoryBody } from '@/lib/spaces/promote-about'
import { withProfileData } from '@/lib/spaces/profile-data'
import { refreshSite } from '@/lib/sites/site-cache'
import { syncInstancesForSurface } from '@/lib/apps/instances'
import { fallbackBlockCoaching } from '@/lib/builder/vera-coach'
import { fieldsForBlock, sanitizeBlockContent } from '@/lib/entity-blocks/block-content'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import { getIntakeBySpaceId } from '@/lib/importer/store'
import { reseedBlockCopy } from '@/lib/importer/compose'
import type { BusinessProfile } from '@/lib/importer/schema'
import { type ActionResult, ok, fail, isError } from '@/lib/action-result'

/** Keep only valid, de-duplicated ProfileBlockIds from an unknown array (defense in depth on the wire). */
function sanitizeIds(value: unknown): ProfileBlockId[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<ProfileBlockId>()
  const out: ProfileBlockId[] = []
  for (const v of value) {
    if (typeof v !== 'string' || profileBlockById(v) === null) continue
    const id = v as ProfileBlockId
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}

/** Untyped scoped update of the space's preferences jsonb (ADR-246), bound to the resolved id. */
async function updateSpacePreferences(
  spaceId: string,
  preferences: Record<string, unknown>,
  about?: string,
): Promise<boolean> {
  const db = createAdminClient() as unknown as {
    from: (t: string) => {
      update: (v: Record<string, unknown>) => { eq: (c: string, val: string) => Promise<{ error: unknown }> }
    }
  }
  const { error } = await db.from('spaces').update(about === undefined ? { preferences } : { preferences, about }).eq('id', spaceId)
  return !error
}

/**
 * Persist the block-picker layout for a Space. Owner/admin/editor-gated server-side via
 * resolveSpaceManageAccess (fail-closed: a staff preview cannot write). Accepts BOTH shapes at the same
 * spaces.preferences.profileLayout node:
 *   • the S3 FLAT shape ({order,hidden}) — sanitized to known ProfileBlockIds (the S3 vertical editor);
 *   • the U2b GRID shape ({template,slots,hidden}) — sanitized to unified space block ids (the grid
 *     editor). A grid write never emits `order`, so the S3 read path falls back to its fresh default and
 *     nothing the S3 preview renders is disturbed.
 * The chosen node fully replaces preferences.profileLayout, preserving every OTHER preferences key. An
 * empty layout clears the node (back to the fresh default). Returns ActionResult; on success revalidates
 * the profile + preview.
 *
 * INTERNAL (not exported): the wired entry is the slug-keyed saveSpaceGridLayout below, so this stays a
 * same-file helper rather than a public server-action endpoint (an unused export would still be
 * directly POSTable).
 */
async function saveSpaceProfileLayout(
  spaceId: string,
  layout: EntityLayout,
  // WHICH node to write (ADR draft/publish split). Defaults to the PUBLISHED node `profileLayout`
  // (unchanged for the flat S3 editor + any direct caller); the in-rail / live-page autosave passes
  // `profileLayoutDraft`, so editing never touches what the public page renders until an explicit publish.
  target: 'profileLayout' | 'profileLayoutDraft' = 'profileLayout',
): Promise<ActionResult> {
  const caller = await getCallerProfile()

  const space = await getSpaceById(spaceId)
  if (!space) return fail('Space not found.')

  // FAIL-CLOSED: only a manager (owner / admin / editor) may write. staffViewing (a janitor's read-only
  // preview) is deliberately NOT accepted, so the preview never confers a save.
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return fail('You do not have permission to edit this space.')

  // THE FIRST REAL BRANCH POINT OF render_path_space_profile (ADR-1834). Switched on, a NATIVE node
  // document is accepted and stored as nodes; everything else keeps the LIVE-887 refusal, so a stale
  // legacy save can still never overwrite stored nodes. Switched off, or on any read error, nothing changes.
  const nativeWrite = hasNativeNodeStorage(layout) && (await renderPathEnabled('space_profile'))
  const compatibilityError = nativeWrite ? null : legacySpaceLayoutWriteError(layout, space.preferences)
  if (compatibilityError) return fail(compatibilityError)

  // Never trust the wire. A grid write (freeform ROWS from the in-rail builder, ADR-516 Phase D, or the
  // legacy template / slots) sanitizes to unified space ids; a flat S3 write sanitizes to ProfileBlockIds.
  // `node` is the value stored at preferences.profileLayout, or null to clear it.
  let node: Record<string, unknown> | null
  if (nativeWrite) {
    node = sanitizeNodeLayout(layout, 'space') as Record<string, unknown> | null
  } else if (layout && (layout.rows || layout.template || layout.slots || layout.content || layout.style)) {
    node = sanitizeEntityLayout(layout, 'space') as Record<string, unknown> | null
  } else {
    const order = sanitizeIds(layout?.order)
    const hidden = sanitizeIds(layout?.hidden)
    const flat: Record<string, unknown> = {}
    if (order.length) flat.order = order
    if (hidden.length) flat.hidden = hidden
    node = Object.keys(flat).length ? flat : null
  }

  // Merge into the existing preferences blob, preserving every other key.
  const current =
    space.preferences && typeof space.preferences === 'object' && !Array.isArray(space.preferences)
      ? { ...(space.preferences as Record<string, unknown>) }
      : {}
  if (node) current[target] = node
  else delete current[target]

  // 🔴 A DRAFT THAT MATCHES THE PUBLISHED PAGE IS NOT A DRAFT. Autosave writes on every edit and
  // only Publish ever deleted the key, so an owner who dragged a block and then hit Undo kept a
  // draft node forever. That is not cosmetic: `hasUnpublishedChanges` arms a beforeunload prompt
  // and a window.confirm on EVERY admin-rail dismissal, so one edit-then-undo left them confirming
  // a dialog on their own Space with no exit but publishing a change they had already rejected.
  //
  // Compared on what RENDERS (layoutRendersSame), not on stored bytes: a Space that never published
  // has no `profileLayout` at all, and hiding a block leaves its id in both `rows.cells` and
  // `hidden` where the seed path strips it — two encodings of one arrangement that could never
  // match as bytes. Drafts only; a write to the PUBLISHED node is the owner's explicit act and is
  // never second-guessed.
  // A native draft is never auto-cleared: layoutRendersSame compares type-keyed documents (ADR-1834).
  if (!nativeWrite) {
    if (target === 'profileLayoutDraft' && layoutRendersSame(node, current.profileLayout ?? null, 'space')) {
      delete current.profileLayoutDraft
    }
  }

  // PROG-E5 item 1: a draft save sets ONLY the draft key and moves the draft revision the canvas compares against
  // (save_space_profile_draft, which checks manage access again). Until that function is applied, or if the call
  // fails, the whole-blob write below runs as it always has. A published-node write keeps the whole-blob path.
  const keyed = target === 'profileLayoutDraft' && caller?.id
    ? await saveSpaceProfileDraft({
      spaceId: space.id,
      actor: caller.id,
      draft: Object.prototype.hasOwnProperty.call(current, 'profileLayoutDraft') ? (current.profileLayoutDraft as Record<string, unknown>) : null,
      expected: null,
    })
    : null
  if (keyed?.status === 'forbidden') return fail('You do not have permission to edit this space.')
  if (keyed && keyed.status !== 'written' && keyed.status !== 'unavailable') return fail('Could not save your layout. Try again.')
  if (keyed?.status !== 'written' && !(await updateSpacePreferences(space.id, current))) {
    return fail('Could not save your layout. Try again.')
  }

  revalidatePath(`/spaces/${space.slug}/settings/profile`)
  // The in-rail builder lives on the profile ROOT (ADR-516 Phase D), so revalidate THERE so the
  // server-rendered layout reconciles on the next visit (the live preview already repaints from context
  // during the session — no round-trip).
  revalidatePath(`/spaces/${space.slug}`)
  revalidatePath(`/spaces/${space.slug}/profile-preview`)
  return ok()
}

/**
 * Slug-keyed grid save for the in-rail Space page builder (ADR-516 Phase D). The shared EntityLayoutStore
 * mounts on the Space profile ROOT (which knows the slug, not the DB id), so this thin wrapper resolves the
 * Space by slug and delegates to saveSpaceProfileLayout, which OWNER-gates (resolveSpaceManageAccess) and
 * SANITIZES the rows server-side. Returns the `{ error? }` shape the store's debounced flush expects.
 *
 * DRAFT / PUBLISH SPLIT: autosave writes ONLY to the DRAFT node (`profileLayoutDraft`), NEVER the published
 * `profileLayout`. So while the owner edits (the live-page editor + the rail builder both flush through here)
 * the public space page keeps rendering the previously PUBLISHED layout. Going live is an explicit act
 * (publishSpaceProfileLayout below), which promotes the draft onto the published node.
 */
export async function saveSpaceGridLayout(
  slug: string,
  layout: BuilderLayout,
): Promise<{ error?: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }
  const res = await saveSpaceProfileLayout(space.id, layout as EntityLayout, 'profileLayoutDraft')
  return isError(res) ? { error: res.error } : {}
}

/**
 * PUBLISH the Space page: promote the DRAFT layout onto the PUBLISHED node ("go live now"). Owner/admin/
 * editor-gated server-side via resolveSpaceManageAccess (FAIL-CLOSED, re-checked here — a staff previewer
 * cannot publish) and NON-DESTRUCTIVE to unrelated preferences keys (ADR-246 merge):
 *   1. Re-resolve the Space by slug + re-gate the caller (never trust the client).
 *   2. Copy `preferences.profileLayoutDraft` → `preferences.profileLayout`, then CLEAR the draft (it is now
 *      live, so the editor resumes from the freshly published state; `draft ?? published` falls back to it).
 *   3. Set `preferences.profilePublished = true` (going live implies visible on the network).
 * NEVER LOSES the published content: with no draft present the published node is left exactly as-is and only
 * the visible flag is set. Revalidates the profile root + staff preview so the new live page shows at once.
 * Returns the plain `{ error? }` shape the publish bar expects.
 */
export async function publishSpaceProfileLayout(slug: string): Promise<{ error?: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }

  // FAIL-CLOSED: only a manager (owner / admin / editor) may publish. A staff previewer cannot.
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return { error: 'You do not have permission to edit this space.' }

  // Promoting or discarding copies or drops stored bytes and never downgrades them, so with the space
  // render path switched on it is safe over native storage (ADR-1834).
  const compatibilityError = (await renderPathEnabled('space_profile'))
    ? null
    : legacySpaceLayoutWriteError(undefined, space.preferences)
  if (compatibilityError) return { error: compatibilityError }

  // Merge into the existing preferences blob, preserving every other key (non-destructive, ADR-246).
  const current =
    space.preferences && typeof space.preferences === 'object' && !Array.isArray(space.preferences)
      ? { ...(space.preferences as Record<string, unknown>) }
      : {}

  let newAbout: string | undefined
  // Promote the draft onto the published node, then drop the draft. When no draft exists, KEEP the current
  // published layout untouched (never lose it) and just mark the page live.
  if (Object.prototype.hasOwnProperty.call(current, 'profileLayoutDraft')) {
    const draft = current.profileLayoutDraft
    // ONE ABOUT: publishing is when the page goes live, so an About body typed into the draft becomes the
    // Space's own intro here (the Spotlight and the website read it too) and leaves the page's copy.
    const about = draft == null ? null : takeAboutBody(draft)
    // The Story block's body is the Space's longer story (profileData.about), shared the same way.
    const story = about?.body != null || draft != null ? takeStoryBody(about?.body != null ? about.layout : draft) : null
    if (draft == null) delete current.profileLayout
    else current.profileLayout = story?.body != null ? story.layout : about?.body != null ? about.layout : draft
    if (story?.body != null) Object.assign(current, withProfileData(current, { about: story.body }))
    if (about?.body != null && about.body !== (space.about ?? '').trim()) newAbout = about.body
    delete current.profileLayoutDraft
  }
  current.profilePublished = true

  if (!(await updateSpacePreferences(space.id, current, newAbout))) {
    return { error: 'Could not publish your page. Try again.' }
  }

  // PROG-E0 tasks 16+17: record each placed block in app_instances (keyed by node id). Best effort and dark
  // behind EDITOR_CANVAS: it never throws, and a failed sync never fails the publish.
  await syncInstancesForSurface(space.id, { type: 'space-profile', ref: space.id }, current.profileLayout, caller?.id ?? null)

  revalidatePath(`/spaces/${space.slug}`)
  revalidatePath(`/spaces/${space.slug}/profile-preview`)
  // The website renders the published layout too (LIVE-842): without this it kept the old page for up to an hour.
  refreshSite(space.slug)
  return {}
}

/**
 * THROW THE DRAFT AWAY: delete `preferences.profileLayoutDraft` so the editor resumes from the
 * PUBLISHED layout and the "unpublished changes" state clears. Owner/admin/editor-gated server-side
 * (fail-closed, mirroring publishSpaceProfileLayout) and non-destructive to every other preferences
 * key, including `profileLayout` itself — discarding a draft can never touch the live page.
 *
 * 🔴 WHY THIS HAD TO EXIST. Publish was the ONLY thing that ever removed the draft key, so the
 * draft system had a way in and no way out: an owner who tried an arrangement and decided against
 * it was left permanently flagged as having unpublished work, which arms a beforeunload prompt and
 * a confirm on every rail dismissal. Auto-clearing an identical draft (saveSpaceProfileLayout)
 * covers the undo case; this covers "I changed my mind" and any residual the render comparison is
 * deliberately conservative about.
 */
export async function discardSpaceProfileDraft(slug: string): Promise<{ error?: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }

  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return { error: 'You do not have permission to edit this space.' }

  // Promoting or discarding copies or drops stored bytes and never downgrades them, so with the space
  // render path switched on it is safe over native storage (ADR-1834).
  const compatibilityError = (await renderPathEnabled('space_profile'))
    ? null
    : legacySpaceLayoutWriteError(undefined, space.preferences)
  if (compatibilityError) return { error: compatibilityError }

  const current =
    space.preferences && typeof space.preferences === 'object' && !Array.isArray(space.preferences)
      ? { ...(space.preferences as Record<string, unknown>) }
      : {}

  // Nothing to discard is a SUCCESS, not an error: the caller's goal (no draft pending) already holds.
  if (!Object.prototype.hasOwnProperty.call(current, 'profileLayoutDraft')) return {}
  delete current.profileLayoutDraft

  if (!(await updateSpacePreferences(space.id, current))) {
    return { error: 'Could not discard your draft. Try again.' }
  }

  revalidatePath(`/spaces/${space.slug}`)
  revalidatePath(`/spaces/${space.slug}/profile-preview`)
  return {}
}

/**
 * Flip a Space page's DRAFT / PUBLISHED status flag (the in-rail publish bar). Owner/admin/editor-gated
 * server-side via resolveSpaceManageAccess (fail-closed, mirroring saveSpaceProfileLayout) and NON-
 * DESTRUCTIVE: it writes only `preferences.profilePublished`, preserving every other preferences key.
 *
 * This is a STATUS flag + an explicit publish affordance, NOT a visibility gate: who can see the page stays
 * governed by the Space's own visibility (network / private). The reader that consumes this defaults ABSENT
 * to `true`, so every Space that predates the flag stays treated as published — flipping to draft is an
 * explicit, opt-in act, never something a missing key does. Revalidates the profile root so a later visit
 * reconciles. Returns the plain `{ error? }` shape the rail's bar expects.
 */
export async function setProfilePublished(
  slug: string,
  published: boolean,
): Promise<{ error?: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }

  // FAIL-CLOSED: only a manager (owner / admin / editor) may change the flag. A staff previewer cannot.
  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return { error: 'You do not have permission to edit this space.' }

  // Merge into the existing preferences blob, preserving every other key (non-destructive, ADR-246).
  const current =
    space.preferences && typeof space.preferences === 'object' && !Array.isArray(space.preferences)
      ? { ...(space.preferences as Record<string, unknown>) }
      : {}
  current.profilePublished = published

  if (!(await updateSpacePreferences(space.id, current))) {
    return { error: 'Could not update your page. Try again.' }
  }

  revalidatePath(`/spaces/${space.slug}`)
  return {}
}

/** Owner/admin/editor-scoped writing questions. Returns no writable content or persistence. */
export async function reseedSpaceBlockCopy(
  slug: string,
  blockId: string,
  current: Record<string, unknown>,
): Promise<{ questions?: string[]; error?: string }> {
  const caller = await getCallerProfile()
  const space = await getVisibleSpaceBySlug(slug, caller?.id ?? null)
  if (!space) return { error: 'Space not found.' }

  const { canManage } = await resolveSpaceManageAccess(space, caller?.id ?? null, caller?.webRole)
  if (!canManage) return { error: 'You do not have permission to edit this space.' }

  // A hand-built Space has no verified profile to draw on. Give the same field-specific,
  // reviewed prompts as the offline coach, without submitting any content to a provider.
  const intake = await getIntakeBySpaceId(space.id)
  const draft = (intake?.draft as unknown as BusinessProfile | undefined) ?? null
  if (!draft || !(draft.name ?? '').trim()) {
    const questions = fallbackBlockCoaching(fieldsForBlock(blockId)).map((item) => item.question)
    if (!questions.length) return { error: 'Choose a section with a writing field.' }
    return { questions: safeWritingQuestions({ questions }) }
  }

  // Never trust the wire: sanitize the current bag to the block's own schema before the model reads it.
  const safeCurrent = sanitizeBlockContent(blockId, current) ?? {}
  const copy = await reseedBlockCopy(blockId, draft, safeCurrent, { profileId: caller?.id ?? null, spaceId: space.id })
  if (!copy) return { error: 'Could not load writing prompts. Try again.' }
  const currentCaller = await getCallerProfile()
  const currentSpace = await getVisibleSpaceBySlug(slug, currentCaller?.id ?? null)
  if (!currentCaller || currentCaller.id !== caller?.id || currentSpace?.id !== space.id ||
      !(await resolveSpaceManageAccess(currentSpace, currentCaller.id, currentCaller.webRole)).canManage) {
    return { error: 'Your editing access changed. Reopen the builder before asking Vera.' }
  }
  return { questions: safeWritingQuestions(copy) }
}
