import 'server-only'
// THEIR OWN PICTURES REACH THE NEW SPACE (LIVE-3346). The builder kept the visitor's cover, logo and host photo in the
// browser (lib/create-space/uploads.ts) because there was no account yet. Once the Spotlight step has made the Space,
// the published page sends each one here (components/launch/carried-pictures.tsx). This writes it where the Space reads
// it: the cover and logo columns the console's Images card writes (setSpaceImages), and the person's own avatar.
// Never over a choice the owner already made in the console: a cover is replaced only while it is still the kit photo
// the builder set (or empty), a logo and an avatar only while empty.

import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { uploadProfileImage } from '@/lib/storage/profile-images'
import { verifyRasterUpload } from '@/lib/storage/raster-image'
import { SITE_URL } from '@/lib/site'
import { getSpaceById } from '@/lib/spaces/store'
import { getLaunchForOwner } from './store'

type CarriedPictureKind = 'cover' | 'logo' | 'profile'
const MAX_BYTES = 5 * 1024 * 1024
const BUCKET = 'event-media'

type Db = {
  from: (t: string) => {
    select: (c: string) => { eq: (c: string, v: string) => { maybeSingle: () => Promise<{ data: Record<string, unknown> | null }> } }
    update: (v: Record<string, unknown>) => { eq: (c: string, v: string) => Promise<{ error: unknown }> }
  }
  storage: {
    from: (b: string) => {
      upload: (p: string, body: Uint8Array, o: { upsert: boolean; contentType: string }) => Promise<{ error: { message: string } | null }>
      getPublicUrl: (p: string) => { data: { publicUrl: string } }
    }
  }
}

/** A cover the builder set from the kit (one of our own photos), which the visitor's own cover may replace. */
function isKitCover(url: unknown): boolean {
  return typeof url !== 'string' || url === '' || url.startsWith(`${SITE_URL}/`)
}

/** Put one carried picture on the Space their most recent launch made (or their avatar). Returns the Space slug it landed on,
 *  'kept' when the owner already chose something there, or null when it could not be written. */
export async function saveCarriedPicture(profileId: string, kind: CarriedPictureKind, file: File): Promise<string | 'kept' | null> {
  if (file.size === 0 || file.size > MAX_BYTES) return null
  const raster = await verifyRasterUpload(file)
  if (!raster) return null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const launch = await getLaunchForOwner(profileId)
  const space = launch?.spaceId ? await getSpaceById(launch.spaceId) : null
  if (!space || space.ownerProfileId !== profileId) return null
  const db = createAdminClient() as unknown as Db

  if (kind === 'profile') {
    const saved = await saveAvatar(db, profileId, user.id, raster)
    return saved === true ? space.slug : saved
  }

  const { data: row } = await db.from('spaces').select('cover_image_url, brand_logo_url').eq('id', space.id).maybeSingle()
  if (kind === 'cover' ? !isKitCover(row?.cover_image_url) : !!row?.brand_logo_url) return 'kept'
  const path = `${user.id}/space-launch/${space.id}/${kind}-${Date.now()}.${raster.ext}`
  const up = await db.storage.from(BUCKET).upload(path, raster.bytes, { upsert: true, contentType: raster.type })
  if (up.error) return null
  const url = db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
  const patch = kind === 'cover' ? { cover_image_url: url, cover_image_asset_id: null } : { brand_logo_url: url, brand_logo_asset_id: null }
  const { error } = await db.from('spaces').update(patch).eq('id', space.id)
  return error ? null : space.slug
}

/** Their host photo as their avatar, only while they have none. True when written, 'kept' when one exists, null on a miss. */
async function saveAvatar(db: Db, profileId: string, authUserId: string, raster: { type: string; bytes: Uint8Array }): Promise<true | 'kept' | null> {
  const { data: me } = await db.from('profiles').select('avatar_url').eq('id', profileId).maybeSingle()
  if (me?.avatar_url) return 'kept'
  const url = await uploadProfileImage(authUserId, raster.bytes, raster.type, 'avatar')
  const { error } = await db.from('profiles').update({ avatar_url: url }).eq('id', profileId)
  return error ? null : true
}
