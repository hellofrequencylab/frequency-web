'use server'

// The universal Loom image picker's server actions (ADR: one Loom popup for every image upload).
//
// A Loom belongs to the PERSON: everything a user uploads, in any context, is in THEIR Loom
// (library_assets.created_by = them). An image uploaded while editing a SPACE is ALSO attached to that
// Space (space_id), so a teammate editing that Space sees it under the Space's category. So the picker
// has two kinds of scope: the caller's PERSONAL uploads ('mine') and each SPACE they run (by id).
//
// Every read + write RE-RESOLVES + RE-GATES server-side (the client is never trusted): a space scope
// requires the caller to manage that Space (canEditProfile, the same authority uploadToLoom uses);
// 'mine' requires only a signed-in caller. The ONE exception is the Studio-only actions at the foot of
// this file (deleteSpaceLoomImage, updateSpaceLoomImageMeta, spaceLoomImageUsage), which decide on the
// Space's `loom` function (canManageSpaceLoom, LIVE-566): the Studio is the management door and the
// picker is the editing door, so switching the Studio off never stops an edit.
// ONE SPACE'S LOOM IS READ ON THE CALLER'S SESSION (LIVE-571, ADR-1613): the picker's space scope, the
// Studio's list, tags and holds-check, and its title/alt/tags edit go through lib/library/space-loom-store.ts,
// where the per-Space policies of 20270345009500 (ADR-1594) are the lock and the checks here are the
// second wall. Still on the service role, each for a stated reason: the personal 'mine' scope (a personal
// upload lives in the root Space, which the caller's session cannot read), and every write that is half a
// storage object (the upload, the fork copy, the delete; storage policies are PROG-D6). Uploads run through
// the service-role admin client so they never depend on a live browser Storage session token, the fragile
// path that returned "new row violates row-level security policy". FAIL-SAFE throughout.

import { getCallerProfile } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSpaceById, getSpaceBySlug, loadRootSpaceId } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { canManageSpaceLoom } from '@/lib/library/space-loom-access'
import { normalizeAssetMeta } from '@/lib/library/asset-meta'
import { findLibraryAssetUsage } from '@/lib/library/usage'
import { ownImagePlacements } from './own-image-placements'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import {
  listLoomScopeImages,
  listLoomScopeTags,
  deleteSpaceLibraryAsset,
  forkLibraryAsset,
  forkIfShared,
  type LoomPickAsset,
  type LoomSharedMode,
} from '@/lib/library/store'
import { withLoomProofs } from '@/lib/library/asset-urls'
import { removeLibraryProof } from '@/lib/library/proof-object'
import { LIBRARY_PRIVATE_BUCKET } from '@/lib/library/protect-move'
import {
  listSpaceLoomImages,
  listSpaceLoomTags,
  spaceLoomHoldsAsset,
  updateSpaceLoomAssetMeta,
} from '@/lib/library/space-loom-store'
import { uploadAuthorizedLoomImage } from './authorized-image-upload'
import { loomQuotaFor, loomStorageUsed, loomMeter, type LoomMeter } from '@/lib/library/quota'
import { resolveElement } from '@/lib/elements/store'
import { elementDef } from '@/lib/elements/registry'
import { elementFeatureOn, elementChoice, type ViewerRoleCtx } from '@/lib/elements/config'

/** One selectable Loom scope in the picker's left rail. `key` is 'mine', or a Space (by id OR slug —
 *  see spaceForScopeKey: the page/block editors only ever carry the slug). */
export interface LoomScope {
  key: string
  label: string
  kind: 'mine' | 'space'
}

/** The Loom picker's resolved config for THIS viewer (from the element_settings master, role-gated).
 *  The picker honors it: which tabs render and which scope it opens on. */
export interface LoomPickerConfig {
  tabs: { images: boolean; icons: boolean; elements: boolean; tags: boolean; spaces: boolean; airwaves: boolean }
  defaultScope: 'mine' | 'space'
}

const DEFAULT_LOOM_CONFIG: LoomPickerConfig = {
  tabs: { images: true, icons: true, elements: true, tags: true, spaces: true, airwaves: true },
  defaultScope: 'mine',
}

/** Resolve the Loom element config for the caller (global context: community_role + staff), role-gating
 *  each feature. FAIL-SAFE to the registry defaults. */
async function resolveLoomConfig(
  caller: { community_role?: unknown; webRole?: unknown } | null,
): Promise<LoomPickerConfig> {
  const def = elementDef('loom-picker')
  const resolved = await resolveElement('loom-picker')
  if (!def || !resolved) return DEFAULT_LOOM_CONFIG
  const ctx: ViewerRoleCtx = {
    communityRole: (caller?.community_role as ViewerRoleCtx['communityRole']) ?? null,
    webRole: (caller?.webRole as ViewerRoleCtx['webRole']) ?? null,
  }
  const on = (k: string) => elementFeatureOn(def, resolved, k, ctx)
  return {
    tabs: {
      images: on('tab.images'),
      icons: on('tab.icons'),
      elements: on('tab.elements'),
      tags: on('tab.tags'),
      spaces: on('tab.spaces'),
      airwaves: on('tab.airwaves'),
    },
    defaultScope: elementChoice(resolved, 'defaultScope') === 'space' ? 'space' : 'mine',
  }
}

/** The caller's Loom scopes + resolved config. Scopes: their personal uploads first, then each Space
 *  they run (a per-space category). Config: the role-gated element_settings for the Loom picker.
 *  FAIL-SAFE to just 'mine' + the default config. */
export async function loomScopes(): Promise<{ scopes: LoomScope[]; config: LoomPickerConfig }> {
  const caller = await getCallerProfile()
  if (!caller) return { scopes: [], config: DEFAULT_LOOM_CONFIG }
  let spaces: { id: string; name: string }[] = []
  try {
    spaces = (await listOperatedSpaces(caller.id)).map((s) => ({ id: s.id, name: s.name }))
  } catch {
    spaces = []
  }
  const config = await resolveLoomConfig(caller)
  return {
    scopes: [
      { key: 'mine', label: 'My uploads', kind: 'mine' },
      ...spaces.map((s) => ({ key: s.id, label: s.name, kind: 'space' as const })),
    ],
    config,
  }
}

/** ONE authorized Loom scope + the role-gated config, for a picker locked to a single context (the
 *  Space/profile/page being edited; `scopeKey` is 'mine', a Space id, or a Space slug). Unlike
 *  loomScopes() this never lists every operated Space: it
 *  authorizes just `scopeKey` (via resolveScope) and returns that one scope's label, or `scope: null`
 *  when the caller cannot read it. FAIL-SAFE — an unauthorized/missing scopeKey yields a null scope +
 *  default config, never a throw. */
export async function loomScope(
  scopeKey: string,
): Promise<{ scope: LoomScope | null; config: LoomPickerConfig }> {
  const caller = await getCallerProfile()
  if (!caller) return { scope: null, config: DEFAULT_LOOM_CONFIG }
  const config = await resolveLoomConfig(caller)
  if (scopeKey === 'mine') {
    return { scope: { key: 'mine', label: 'My uploads', kind: 'mine' }, config }
  }
  const resolved = await resolveScope(caller.id, scopeKey)
  if (!resolved) return { scope: null, config }
  let label = 'This library'
  try {
    const space = await spaceForScopeKey(scopeKey)
    if (space?.name) label = space.name
  } catch {
    // keep the fallback label
  }
  return { scope: { key: scopeKey, label, kind: 'space' }, config }
}

/** The Space a scope key names: its id, else its SLUG. Both are accepted because the surfaces that lock
 *  the picker to one library carry different handles — the settings forms hold the Space id, while the
 *  page/block editors (the profile builder, the on-canvas editor, the Puck space editor) only ever carry
 *  the slug. Neither is trusted: the key is just a lookup, and every caller re-gates on the resolved
 *  Space below (mirrors lib/page-editor/space-editor-context, where the slug is UX plumbing only). */
async function spaceForScopeKey(scopeKey: string) {
  return (await getSpaceById(scopeKey)) ?? (await getSpaceBySlug(scopeKey))
}

/** Resolve + AUTHORIZE a scope key to a concrete query scope. 'mine' = the caller's personal Loom;
 *  a Space (id or slug) requires the caller to manage that Space (owner/admin/editor). Null on any miss.
 *  The returned `spaceId` is always the resolved Space's REAL id, whichever handle came in. */
async function resolveScope(
  callerId: string,
  scopeKey: string,
): Promise<{ createdBy: string; spaceIds?: string[] } | { spaceId: string } | null> {
  if (scopeKey === 'mine') {
    // A person's Loom is EVERYTHING they own: their own uploads (created_by) UNION every image uploaded to
    // a Space they OWN. So a page/space owner picks from all of it in one place, not just what they
    // personally uploaded. Owned spaces only (via 'owner', not admin'd) — the person who owns the page owns
    // its library. Fail-safe: a bad space read just drops the union back to the personal set.
    let spaceIds: string[] = []
    try {
      spaceIds = (await listOperatedSpaces(callerId)).filter((s) => s.via === 'owner').map((s) => s.id)
    } catch {
      spaceIds = []
    }
    return { createdBy: callerId, spaceIds }
  }
  // FAIL-SAFE: a transient DB error resolving/authorizing the space must not throw (the picker's
  // contract is "never a throw" → an empty, safe picker), so swallow it to a null (unauthorized) scope.
  try {
    const space = await spaceForScopeKey(scopeKey)
    if (!space) return null
    const caps = await getSpaceCapabilities(space, callerId, { freshMembership: true })
    if (!caps.canEditProfile) return null
    return { spaceId: space.id }
  } catch {
    return null
  }
}

/** MAKE IT YOURS (LIVE-569, ADR-1587): copy one Frequency shared image into a Space's own Loom, so the
 *  Space can rename, caption, retag or remove its copy without touching the master. The Space-side door
 *  to forkLibraryAsset, gated like the Studio's other doors on the Space's `loom` function
 *  (canManageSpaceLoom, LIVE-566), because making a copy is managing the library, not placing an image.
 *  The store re-reads the master and refuses one that is not the root Space's AND public, whatever id
 *  arrived, and asks the storage budget (loomAdmits) before the copy is stored. Returns the copy's id and
 *  URL (an earlier copy of the same master is the answer, not a second one). FAIL-SAFE: every miss is a
 *  sentence. */
export async function forkSharedLoomImage(
  spaceKey: string,
  assetId: string,
): Promise<{ id: string; url: string; reused: boolean } | { error: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to manage this library.' }
  if (!assetId) return { error: 'Nothing to copy.' }
  const ctx = await loomSpaceAndRole(caller.id, spaceKey)
  if (!ctx || !canManageSpaceLoom(ctx.space, ctx.role)) return { error: 'You cannot manage that library.' }
  return forkLibraryAsset(ctx.space.id, assetId, caller.id)
}

/** The images in one scope for the picker grid, plus that scope's tag facets. `view='elements'` keeps
 *  only AI-generated images. `shared` widens a SPACE scope to the Frequency shared library (LIVE-569):
 *  'with' for the picker (its own rows and the root's public ones, badged apart by `ownedByViewer`),
 *  'only' for the Studio's Frequency shelf; the personal scope ignores it. Gated + FAIL-SAFE. */
export async function loomImages(
  scopeKey: string,
  opts: { q?: string; tag?: string; kinds?: string[]; generatedOnly?: boolean; shared?: LoomSharedMode } = {},
): Promise<{ assets: LoomPickAsset[]; tags: string[] }> {
  const caller = await getCallerProfile()
  if (!caller) return { assets: [], tags: [] }
  const scope = await resolveScope(caller.id, scopeKey)
  if (!scope) return { assets: [], tags: [] }
  // The asset families this view wants (purpose-scoped): the picker passes ['image'] for photos,
  // ['icon'] for the Icons view, ['image','element'] + generatedOnly for Elements, etc.
  const kinds = opts.kinds && opts.kinds.length ? opts.kinds : ['image']
  // A Space scope reads on the caller's session (LIVE-571): the policies decide, this gate is the
  // second wall. The personal scope stays on the service role (see the file header).
  const [rows, tags] =
    'spaceId' in scope
      ? await Promise.all([
          listSpaceLoomImages(scope.spaceId, { q: opts.q, tag: opts.tag, kinds, generatedOnly: opts.generatedOnly, shared: opts.shared, includeProtected: true }),
          opts.shared === 'only' ? Promise.resolve([] as string[]) : listSpaceLoomTags(scope.spaceId, kinds),
        ])
      : await Promise.all([
          listLoomScopeImages(scope, { q: opts.q, tag: opts.tag, kinds, generatedOnly: opts.generatedOnly, includeProtected: true }),
          listLoomScopeTags(scope, kinds),
        ])
  // PROOFS, NOT MASTERS (LIVE-580, ADR-1623): a protected row leaves here with a signed link to its
  // stored 480px proof as its url and no storage key, and the picker renders it without letting it
  // be placed. The master of a protected asset never reaches a picker, so it is never stored in a page.
  const assets = await withLoomProofs(rows)
  return { assets, tags }
}

/** The Space Loom Studio's storage meter (LIVE-567): what this Space's Loom stores against its cap,
 *  in words. Gated like the Studio's other actions (the caller must manage the Space; the personal
 *  'mine' scope has no meter). A failed read is `read: false`, never a throw, so the meter can never
 *  block the page. Null when the caller cannot manage the Space. */
export async function loomQuotaMeter(spaceKey: string): Promise<LoomMeter | null> {
  const caller = await getCallerProfile()
  if (!caller) return null
  const scope = await resolveScope(caller.id, spaceKey)
  if (!scope || !('spaceId' in scope)) return null
  const space = await getSpaceById(scope.spaceId).catch(() => null)
  if (!space) return null
  return loomMeter(loomQuotaFor(space), await loomStorageUsed(scope.spaceId))
}

/** Upload an image into a Loom scope (service-role, so it never hits the browser-session RLS trap) and
 *  return its public URL + id. A space scope attaches the asset to that Space (space_id); a personal
 *  upload attaches to the root library but is stamped created_by the caller, so it always surfaces
 *  under "My uploads". Gated on the scope. */
export async function uploadLoomImage(
  scopeKey: string,
  formData: FormData,
): Promise<{ url: string; id: string } | { error: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to upload.' }
  const scope = await resolveScope(caller.id, scopeKey)
  if (!scope) return { error: 'You cannot add to that library.' }

  const spaceId = 'spaceId' in scope ? scope.spaceId : await loadRootSpaceId()
  if (!spaceId) return { error: 'Could not resolve your library.' }
  // Personal uploads share the root bucket. A duplicate by a different
  // creator would never appear in this person's own library after reload.
  if ('createdBy' in scope) return uploadAuthorizedLoomImage(spaceId, caller.id, formData, true, 'personal')
  return uploadAuthorizedLoomImage(spaceId, caller.id, formData)
}

/** The Space a Studio-only action names (`spaceKey`, id or slug) and the caller's role on it, for the
 *  action to put through canManageSpaceLoom (LIVE-566, ADR-1578) at its own door. The personal 'mine'
 *  scope is not a Space, so it never resolves here. FAIL-SAFE: any error reads as no Space. */
async function loomSpaceAndRole(callerId: string, spaceKey: string) {
  try {
    const space = spaceKey === 'mine' ? null : await spaceForScopeKey(spaceKey)
    if (!space) return null
    const caps = await getSpaceCapabilities(space, callerId, { freshMembership: true })
    return { space, role: caps.role }
  } catch {
    return null
  }
}

/** Is `assetId` one of this Space's own Loom rows? A read bound to space_id, on the caller's session
 *  (LIVE-571), so the policy answers too; a failed read is NO. Asked before a usage read, so a Space
 *  never learns where another Space's image is placed. */
async function spaceHoldsAsset(spaceId: string, assetId: string): Promise<boolean> {
  try {
    return await spaceLoomHoldsAsset(spaceId, assetId)
  } catch {
    return false
  }
}

/** The refusal a Space delete returns while the image is still placed (LIVE-568). The admin door's
 *  sentence, less its "Archive it instead": the Space Studio has no archive. */
function placedRefusal(pages: number): string {
  return `This image is on ${pages} page${pages === 1 ? '' : 's'}. Take it off ${pages === 1 ? 'that page' : 'those pages'} first, then remove it here.`
}

/** Delete an image from a SPACE's Loom (the Loom Studio's remove control). Gated on the Space's `loom`
 *  FUNCTION through canManageSpaceLoom (LIVE-566, ADR-1578): the switch and the min-role bar the Space set,
 *  NOT the picker's `canEditProfile` scope, because this is the Studio's management door and the picker is
 *  the editing door (ADR-1559 §4). Only a Space (by id or slug) is deletable here: the personal 'mine' scope
 *  is not a Space, so it is rejected (a person's cross-space uploads are managed where they live).
 *
 *  SAFE DELETE (LIVE-568, ADR-1586): the admin door's guard (PROG-D4, ADR-1502). The usage index is read
 *  first; an image still placed on a page is refused with the count, and a FAILED read refuses too
 *  (deleting what you could not prove unused is the destructive half of ADR-979). Best-effort removes the
 *  stored object after the row. FAIL-SAFE: any error resolving the Space reads as no access. */
export async function deleteSpaceLoomImage(
  spaceKey: string,
  assetId: string,
): Promise<{ ok: true } | { error: string }> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to manage this library.' }
  if (!assetId) return { error: 'Nothing to remove.' }
  const ctx = await loomSpaceAndRole(caller.id, spaceKey)
  if (!ctx || !canManageSpaceLoom(ctx.space, ctx.role)) return { error: 'You cannot manage that library.' }
  const spaceId = ctx.space.id
  if (!(await spaceHoldsAsset(spaceId, assetId))) return { error: 'That image is not in this library.' }
  const usage = await findLibraryAssetUsage(assetId)
  if (!usage.ok) return { error: 'Could not check where this image is used, so it stays. Try again.' }
  if (usage.pages > 0) return { error: placedRefusal(usage.pages) }
  const removed = await deleteSpaceLibraryAsset(spaceId, assetId)
  if (!removed) return { error: 'That image could not be removed. Try again.' }
  if (removed.bucket && removed.path) {
    try {
      await createAdminClient().storage.from(removed.bucket).remove([removed.path])
      // A protected image's stored proof goes with it (LIVE-580).
      if (removed.bucket === LIBRARY_PRIVATE_BUCKET) await removeLibraryProof(removed.path)
    } catch {
      /* best-effort: the row is already gone, a lingering object is harmless */
    }
  }
  return { ok: true }
}

/** Rename, caption or retag ONE image in a Space's Loom (LIVE-568, ADR-1586): the Space Studio's
 *  editor. Same door as the delete (canManageSpaceLoom), same validation as the Loom Studio drawer
 *  (normalizeAssetMeta), and a write bound to space_id, so an id from another Space updates nothing.
 *  Returns the saved words so the Studio shows what the row now holds. */
export async function updateSpaceLoomImageMeta(
  spaceKey: string,
  assetId: string,
  fields: { title?: string; alt?: string; tags?: string },
): Promise<
  { ok: true; id: string; forked: boolean; title: string | null; alt: string | null; tags: string[] | null } | { error: string }
> {
  const caller = await getCallerProfile()
  if (!caller) return { error: 'Sign in to manage this library.' }
  if (!assetId) return { error: 'Nothing to edit.' }
  const ctx = await loomSpaceAndRole(caller.id, spaceKey)
  if (!ctx || !canManageSpaceLoom(ctx.space, ctx.role)) return { error: 'You cannot manage that library.' }
  const spaceId = ctx.space.id
  const words = normalizeAssetMeta({ title: fields?.title, alt: fields?.alt, tags: fields?.tags })
  if ('error' in words) return { error: words.error }
  // FORK ON EDIT (LIVE-569, ADR-1587): a Frequency shared image is copied into this Space first (under
  // the storage budget) and the COPY is what gets edited, so a Space never writes a root row and is
  // never simply refused. Its own row is itself. `id` tells the Studio which row now holds the words.
  const target = await forkIfShared(spaceId, assetId, caller.id)
  if ('error' in target) return { error: target.error }
  // On the caller's session (LIVE-571): the update policy asks private.can_write_space_content, so a
  // role the Space lets into the Studio but not write content (or staff outside the Space) is refused
  // by the database, in words, rather than told the image is missing.
  const out = await updateSpaceLoomAssetMeta(spaceId, target.id, words.patch)
  if (out === 'missing') return { error: 'That image is not in this library.' }
  if (out === 'refused') return { error: 'Your role in this space cannot edit its images.' }
  if (out === 'failed') return { error: 'That did not save. Try again.' }
  return {
    ok: true,
    id: target.id,
    forked: target.forked,
    title: words.patch.title ?? null,
    alt: words.patch.alt ?? null,
    tags: words.patch.tags ?? null,
  }
}

/** How many pages place ONE image of a Space's Loom (LIVE-568): the count the Studio shows next to
 *  Remove, so a refused delete is never the first a person hears of it. Same door as the delete, and
 *  only for this Space's own rows. Only local page names can leave this action. A
 *  failed read is `ok: false`, which the Studio says as "could not check", never as zero. */
export async function spaceLoomImageUsage(
  spaceKey: string,
  assetId: string,
): Promise<{ ok: true; pages: number; localPages?: { name: string; live: boolean }[] } | { ok: false }> {
  const caller = await getCallerProfile()
  if (!caller || !assetId) return { ok: false }
  const ctx = await loomSpaceAndRole(caller.id, spaceKey)
  if (!ctx || !canManageSpaceLoom(ctx.space, ctx.role)) return { ok: false }
  if (!(await spaceHoldsAsset(ctx.space.id, assetId))) return { ok: false }
  const usage = await findLibraryAssetUsage(assetId)
  if (!usage.ok) return { ok: false }
  const localPages = ownImagePlacements(ctx.space.id, usage)
  return { ok: true, pages: usage.pages, ...(localPages.length ? { localPages } : {}) }
}
