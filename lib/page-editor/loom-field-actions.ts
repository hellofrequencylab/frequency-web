'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { insertSpaceLibraryImage, findLibraryAssetBySha256 } from '@/lib/library/store'
import { ingestImageBytes } from '@/lib/library/ingest'
import { loomAdmits } from '@/lib/library/quota'
import { readImageDescriptor } from '@/lib/library/image-describe'
import { classifyLoomUpload, classifyPageUpload, fallbackExtFor, fallbackMimeFor, RECORDINGS_MEDIA_BUCKET } from '@/lib/library/upload-kinds'
import { createRecording } from '@/lib/airwaves/recordings'
import type { Recording } from '@/lib/airwaves/types'

// Server actions behind the Loom-backed image field (lib/page-editor/loom-image-field.tsx). A
// 'use server' module exports ONLY async functions, so the pure field component + its Puck config
// import THESE, never a server-only module (the build trap: the editor bundle stays client-safe and
// the public profile ships no editor runtime).
//
// GATE: these are used by a SPACE OPERATOR editing their OWN profile, who is usually NOT platform
// staff. So every action RE-RESOLVES the space from its `slug` and RE-GATES caps.canEditProfile
// (owner / admin / editor) server-side, the SAME authority the space-landing publish action uses
// (app/(main)/spaces/[slug]/edit-page/actions.ts). The slug is threaded from the editor via the
// SpaceEditor context (lib/page-editor/space-editor-context.tsx); the client can lie about it, so the
// server treats it as untrusted and re-checks permission against the resolved space.
//
// SCOPE: uploads file into the SPACE'S OWN Loom (library_assets with space_id = <this space>,
// visibility = 'space') -- NEVER the shared root/public library. Browsing/reuse goes through the
// shared Loom picker (listLoomScopeImages in lib/loom/picker-actions.ts); this module owns only the
// upload. Images resolve through the Loom asset `url` (the library-media public URL), so a picked
// asset and an uploaded asset resolve identically.

/** Resolve + AUTHORIZE the caller as an editor (owner / admin / editor) of `slug`'s space. Returns the
 *  space id, or null on any miss (unknown slug, not visible, no edit permission). Untrusted slug: the
 *  gate is the authority, so a client that passes another space's slug still fails unless the caller
 *  can actually edit THAT space. */
async function authorizeSpaceEditor(slug: string | null | undefined): Promise<string | null> {
  const s = (slug ?? '').trim()
  if (!s) return null
  try {
    const caller = await getCallerProfile()
    const viewerProfileId = caller?.id ?? null
    const space = await getVisibleSpaceBySlug(s, viewerProfileId)
    if (!space) return null
    const caps = await getSpaceCapabilities(space, viewerProfileId)
    if (!caps.canEditProfile) return null // owner / admin / editor (the write authority)
    return space.id
  } catch {
    return null
  }
}

/** Upload a file and FILE IT INTO the SPACE'S OWN Loom (library_assets, space_id = this space,
 *  visibility = 'space'), then return its served public URL. Gated on per-space edit permission. The
 *  block stores that URL (the same address the Loom serves it at), so a picked asset + an uploaded
 *  asset resolve identically. Rolls back the stored file if the catalog insert fails, so a failed
 *  upload never litters storage.
 *
 *  Airwaves P0 (ADR-608) widens the ACCEPTED types beyond images: an image still routes to
 *  library-media at kind='image' with the 20 MB ceiling BYTE-IDENTICALLY, while audio/video route to
 *  the PUBLIC page-media bucket at kind='audio'|'video' with the 500 MB ceiling (recordings-media is
 *  private, so an address in it does not play on a page). classifyPageUpload is the single place that
 *  mapping lives. A non-image/audio/video file is still rejected. */
export async function uploadToLoom(
  slug: string,
  formData: FormData,
): Promise<{ url: string; id: string } | { error: string }> {
  const spaceId = await authorizeSpaceEditor(slug)
  if (!spaceId) return { error: 'You do not have access to add files to this space.' }

  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'No file chosen.' }
  const target = classifyPageUpload(file.type)
  if (!target) return { error: 'Choose an image, audio, or video file.' }
  if (file.size > target.maxBytes) {
    const limitMb = Math.round(target.maxBytes / 1024 / 1024)
    return { error: `File is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is ${limitMb} MB.` }
  }

  const admin = createAdminClient()
  const ext = (file.name.split('.').pop() || fallbackExtFor(target.kind)).toLowerCase().replace(/[^a-z0-9]/g, '')
  const stamp = `${Date.now()}-${Math.round(Math.random() * 1e6).toString(36)}`
  // Namespace the object under the owning space, so a space's uploads live in its own storage prefix.
  const path = `${spaceId}/${stamp}.${ext}`

  // INGEST (PROG-D1). Images are stripped + checksummed + measured; audio/video pass through
  // `ingestImageBytes` too, where the strip is a no-op and the checksum still earns its dedupe.
  const ingested = ingestImageBytes(new Uint8Array(await file.arrayBuffer()), file.type)
  const duplicate = await findLibraryAssetBySha256(spaceId, ingested.sha256)
  // A copy filed as a recording sits in the private bucket: its address does not play on a page.
  if (duplicate?.url && !duplicate.url.includes(`/${RECORDINGS_MEDIA_BUCKET}/`)) return { url: duplicate.url, id: duplicate.id }

  // BUDGET (LIVE-629, ADR-1602): the same gate as the picker's upload door (loomAdmits, ADR-1585).
  // After the dedupe (a duplicate stores nothing) and BEFORE storage. Every kind counts: an audio or
  // video file is a file-backed row in this Space's Loom, so the sum already weighs it. A failed
  // Space read or a failed sum refuses; the refusal is returned, never thrown.
  const verdict = await loomAdmits(spaceId, ingested.bytes.byteLength)
  if (!verdict.ok) return { error: verdict.error }

  const { error: upErr } = await admin.storage
    .from(target.bucket)
    .upload(path, ingested.bytes, { contentType: file.type || fallbackMimeFor(target.kind), upsert: false })
  if (upErr) return { error: upErr.message }

  const { data: pub } = admin.storage.from(target.bucket).getPublicUrl(path)

  const base = (file.name.replace(/\.[^.]+$/, '') || target.kind).slice(0, 120)
  const slugified = `${base}-${stamp}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

  const id = await insertSpaceLibraryImage({
    spaceId,
    title: base,
    slug: slugified,
    storageBucket: target.bucket,
    storagePath: path,
    url: pub.publicUrl,
    mime: file.type || fallbackMimeFor(target.kind),
    bytes: ingested.bytes.byteLength,
    kind: target.kind,
    // Stamp the uploader so this asset shows in their personal Loom ("My uploads"), like the picker does.
    createdBy: (await getCallerProfile())?.id ?? null,
    source: 'upload',
    sha256: ingested.sha256,
    width: ingested.width,
    height: ingested.height,
    ...readImageDescriptor(formData),
  })
  if (!id) {
    // Roll back the orphaned file so a failed insert doesn't leave litter in storage.
    await admin.storage.from(target.bucket).remove([path])
    return { error: 'Could not save the file to your library. Try again.' }
  }

  return { url: pub.publicUrl, id }
}

// ── Airwaves: DIRECT recording upload (LIVE-2682) ────────────────────────────────────────────────────
// A recording used to ride a server action as FormData, and Vercel refuses any request body over 4.5 MB
// (next.config's 10 MB bodySizeLimit never gets a say), so every real recording (a 30 minute MP3 is
// ~30 MB) failed before it reached the server. Not one recording had ever been stored.
//
// Now the browser sends the file STRAIGHT to the recordings-media bucket through a one-time signed upload
// URL, and the server only does the two small steps either side. They live HERE, beside uploadToLoom,
// because they are the same storage writes into the same Space prefix under the same editor gate:
//
//   1. startRecordingUpload   authorize the Space editor, classify the file, check the 500 MB ceiling and
//                             the Loom budget, mint a signed upload URL under `<spaceId>/`.
//   2. (browser)              uploadToSignedUrl(path, token, file)  (lib/airwaves/upload-recording.ts)
//   3. finishRecordingUpload  re-authorize, confirm the object exists under THIS Space's prefix and read its
//                             real size, file it into the Loom (library_assets) and create the Recording.
//
// Every refusal is a returned { ok: false, error }, never a throw.

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

interface RecordingUploadTicket {
  bucket: string
  path: string
  token: string
}

/** The Space `spaceKey` names (its slug, or its id from a Loom picker scope), authorized for an editor. */
async function recordingEditorSpace(spaceKey: string): Promise<{ spaceId: string; profileId: string } | { error: string }> {
  const caller = await getCallerProfile()
  const profileId = caller?.id ?? null
  if (!profileId) return { error: 'Sign in to add a recording.' }
  const key = (spaceKey ?? '').trim()
  if (!key) return { error: 'That space is not available.' }
  const space = (await getVisibleSpaceBySlug(key, profileId).catch(() => null)) ?? (await getSpaceById(key).catch(() => null))
  if (!space) return { error: 'That space is not available.' }
  const caps = await getSpaceCapabilities(space, profileId)
  if (!caps.canEditProfile) return { error: 'You do not have access to add recordings here.' }
  return { spaceId: space.id, profileId }
}

/** Step 1: a signed upload URL for one audio or video file, filed under this Space's storage prefix. */
export async function startRecordingUpload(
  slug: string,
  file: { name: string; type: string; size: number },
): Promise<Result<RecordingUploadTicket>> {
  const who = await recordingEditorSpace(slug)
  if ('error' in who) return { ok: false, error: who.error }

  const target = classifyLoomUpload(file?.type ?? '')
  if (!target || (target.kind !== 'audio' && target.kind !== 'video')) {
    return { ok: false, error: 'Airwaves takes an audio or video file. Pick one of those.' }
  }
  const size = Number(file?.size)
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'That file is empty.' }
  if (size > target.maxBytes) return { ok: false, error: 'That file is too large. The ceiling is 500 MB.' }

  const verdict = await loomAdmits(who.spaceId, size)
  if (!verdict.ok) return { ok: false, error: verdict.error }

  const ext = ((file.name ?? '').split('.').pop() || fallbackExtFor(target.kind)).toLowerCase().replace(/[^a-z0-9]/g, '') || fallbackExtFor(target.kind)
  const stamp = `${Date.now()}-${Math.round(Math.random() * 1e6).toString(36)}`
  const path = `${who.spaceId}/${stamp}.${ext}`

  const { data, error } = await createAdminClient().storage.from(target.bucket).createSignedUploadUrl(path)
  if (error || !data?.token) return { ok: false, error: 'Could not start the upload. Try again.' }
  return { ok: true, value: { bucket: target.bucket, path: data.path ?? path, token: data.token } }
}

/** Step 3: the file is in storage; file it into the Loom and create its Recording. */
export async function finishRecordingUpload(
  slug: string,
  input: { path: string; name: string; type: string; title?: string },
): Promise<Result<Recording>> {
  const who = await recordingEditorSpace(slug)
  if ('error' in who) return { ok: false, error: who.error }

  const target = classifyLoomUpload(input?.type ?? '')
  if (!target || (target.kind !== 'audio' && target.kind !== 'video')) {
    return { ok: false, error: 'Airwaves takes an audio or video file. Pick one of those.' }
  }

  // The path must sit under THIS Space's prefix, one level deep: a client cannot claim another Space's
  // object, or a file it did not just upload through step 1.
  const path = (input?.path ?? '').trim()
  const prefix = `${who.spaceId}/`
  const fileName = path.slice(prefix.length)
  if (!path.startsWith(prefix) || !fileName || fileName.includes('/')) {
    return { ok: false, error: 'That upload could not be found. Try again.' }
  }

  const admin = createAdminClient()
  const bucket = admin.storage.from(target.bucket)
  const { data: listed } = await bucket.list(who.spaceId, { search: fileName, limit: 5 })
  const object = (listed ?? []).find((o) => o.name === fileName)
  if (!object) return { ok: false, error: 'That upload did not finish. Try again.' }
  const sizeRaw = (object.metadata as { size?: unknown } | null)?.size
  const bytes = typeof sizeRaw === 'number' && sizeRaw > 0 ? sizeRaw : null

  const { data: pub } = bucket.getPublicUrl(path)
  const base = ((input.name ?? '').replace(/\.[^.]+$/, '') || target.kind).slice(0, 120)
  const assetSlug = `${base}-${fileName.replace(/\.[^.]+$/, '')}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')

  const assetId = await insertSpaceLibraryImage({
    spaceId: who.spaceId,
    title: base,
    slug: assetSlug,
    storageBucket: target.bucket,
    storagePath: path,
    url: pub.publicUrl,
    mime: input.type,
    bytes,
    kind: target.kind,
    createdBy: who.profileId,
    source: 'upload',
  })
  if (!assetId) {
    await bucket.remove([path])
    return { ok: false, error: 'Could not save the file to your library. Try again.' }
  }

  const title = (input.title ?? '').trim() || base
  const created = await createRecording(who.profileId, {
    spaceId: who.spaceId,
    loomAssetId: assetId,
    mediaKind: target.kind,
    title,
    price: { mode: 'free' },
    visibility: 'space',
  })
  return created
}
