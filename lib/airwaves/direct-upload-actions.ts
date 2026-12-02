'use server'

// Airwaves — DIRECT recording upload (LIVE-2682). A recording used to ride a server action as FormData,
// and Vercel refuses any request body over 4.5 MB (next.config's 10 MB bodySizeLimit never gets a say), so
// every real recording (a 30 minute MP3 is ~30 MB) failed before it reached the server. Not one recording
// had ever been stored.
//
// Now the browser sends the file STRAIGHT to the recordings-media bucket through a one-time signed upload
// URL, and the server only does the two small steps either side:
//
//   1. startRecordingUpload   authorize the Space editor, classify the file, check the 500 MB ceiling and
//                             the Loom budget, mint a signed upload URL under `<spaceId>/`.
//   2. (browser)              uploadToSignedUrl(path, token, file)
//   3. finishRecordingUpload  re-authorize, confirm the object exists under THIS Space's prefix and read its
//                             real size, file it into the Loom (library_assets) and create the Recording.
//
// Every refusal is a returned { ok: false, error }, never a throw (a thrown server-action message is
// redacted in production).

import { createAdminClient } from '@/lib/supabase/admin'
import { getCallerProfile } from '@/lib/auth'
import { getSpaceById, getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { insertSpaceLibraryImage } from '@/lib/library/store'
import { loomAdmits } from '@/lib/library/quota'
import { classifyLoomUpload, fallbackExtFor } from '@/lib/library/upload-kinds'
import { createRecording } from '@/lib/airwaves/recordings'
import type { Recording } from '@/lib/airwaves/types'

type Result<T> = { ok: true; value: T } | { ok: false; error: string }

export interface RecordingUploadTicket {
  bucket: string
  path: string
  token: string
}

/** The Space `spaceKey` names (its slug, or its id from a Loom picker scope), authorized for an editor. */
async function editorSpace(spaceKey: string): Promise<{ spaceId: string; profileId: string } | { error: string }> {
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
  const who = await editorSpace(slug)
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
  const who = await editorSpace(slug)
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
