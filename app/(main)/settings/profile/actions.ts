'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { mergeProfileMeta, mergeProfileMetaPath, removeProfileMetaKeys } from '@/lib/profiles/meta'
import type { Database } from '@/lib/database.types'
import { sanitizeProfileInput } from '@/lib/profile-input'
import { safeWebsite } from '@/lib/profiles/website'
import { uploadProfileImage } from '@/lib/storage/profile-images'
import { readSpotlightEnabled } from '@/lib/profile/spotlight-flags'
import { writeProfileHeaderFocus, writeProfileAvatarFocus, writeProfileOverlay } from '@/lib/profile/header-focus'
import { withAvatarFocusFragment } from '@/lib/images/avatar-focus'
import { getProfileCapabilities } from '@/lib/core/load-capabilities'

// Owner-only: publish or unpublish your own Spotlight page (the public mini-site).
// Self-scoped — the read and the write both run under the caller's SESSION client, so
// the `profiles: read own` + `profiles: self update` RLS policies enforce auth_user_id
// ownership at the database (defense-in-depth: even a dropped filter can't touch another
// row). The .eq('auth_user_id') stays as the row locator. Requires the owner's Spotlight
// to be ENABLED first (an admin turns that on); publishing is the owner's explicit,
// separate act, so a page never goes public by accident. The write sends ONLY `published`,
// merged inside the `spotlight` key server-side, so every other field of it survives.
export async function setSpotlightPublished(published: boolean): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: me } = await supabase
    .from('profiles')
    .select('id, handle, meta')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!me) throw new Error('Profile not found')

  const meta = (me as { meta?: unknown }).meta
  // Turning on is what needs the setup switch; taking a page down never does.
  if (published === true && !readSpotlightEnabled(meta)) {
    throw new Error('Your Spotlight page is not turned on yet.')
  }

  // 2026-09-07 (LIVE-171, ADR-1235): the read above only gates on `enabled`; the WRITE merges the one
  // field INSIDE the `spotlight` key server-side (merge_profile_meta_path checks auth.uid() owns the
  // row, so the session client keeps its self-scoping). A janitor reset or a theme save landing in
  // the same second is never carried back stale.
  const { error } = await mergeProfileMetaPath(supabase, (me as { id: string }).id, ['spotlight'], { published: published === true })
  if (error) throw new Error(error)

  revalidatePath('/settings/profile')
  const handle = (me as { handle?: string }).handle
  if (handle) revalidatePath(`/spotlight/${handle}`)
}

// Self-serve: any member turns their OWN Spotlight on (or off) — the switch that
// replaces the janitor-only setup gate (ADR-431). Self-scoped via the SESSION client
// (the `profiles: read own` + `profiles: self update` RLS policies enforce auth_user_id
// ownership at the DB) AND capability-checked: `spotlight.enable` is re-resolved
// server-side as the first act, so a member without the capability cannot flip it even by calling the
// action directly. Enabling only sets up the page (the owner still publishes explicitly
// via setSpotlightPublished); DISABLING also unpublishes so a turned-off page can't stay
// live at its public URL. A janitor's force-toggle (admin/members) is unchanged.
export async function setMySpotlightEnabled(enabled: boolean): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: me } = await supabase
    .from('profiles')
    .select('id, handle, meta')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!me) throw new Error('Profile not found')

  const caps = await getProfileCapabilities((me as { id: string }).id)
  if (!caps.has('spotlight.enable')) {
    throw new Error('We could not turn your Spotlight on. Try again.')
  }

  // 2026-09-07 (LIVE-171): only the flag(s) this switch owns are sent, merged INSIDE the `spotlight`
  // key server-side; turning off also unpublishes, in the same statement.
  const patch: Record<string, unknown> = enabled ? { enabled: true } : { enabled: false, published: false }
  const { error } = await mergeProfileMetaPath(supabase, (me as { id: string }).id, ['spotlight'], patch)
  if (error) throw new Error(error)

  revalidatePath('/settings/profile')
  const handle = (me as { handle?: string }).handle
  if (handle) revalidatePath(`/spotlight/${handle}`)
}

// Owner-only: reposition your own profile HEADER banner inside its cropped hero window (a CSS
// object-position, "x% y%"). The debounce-target for the drag-to-focus picker in the profile form —
// separate from the big multi-field updateProfile Save so a drag persists on its own without re-running
// the handle-uniqueness check. Self-scoped: the read + write both run under the caller's SESSION client,
// so the `profiles: read own` + `profiles: self update` RLS policies enforce auth_user_id ownership at the
// database. Read-modify-write of the isolated `headerFocal` meta key (writeProfileHeaderFocus normalizes
// and drops the centered default) preserves every other meta key. Mirrors setSpaceCoverFocus.
export async function setProfileHeaderFocus(focus: string): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: me } = await supabase
    .from('profiles')
    .select('id, handle, meta')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!me) throw new Error('Profile not found')

  // 2026-09-05 (scan2 L6-09): "Read-modify-write of the isolated `headerFocal` meta key" above now runs
  // the helper over an EMPTY base to learn what it wants (the key, or its absence at the centered
  // default), then writes ONLY that: a merge of `headerFocal`, or a delete of it. No sibling key is
  // ever carried back, so a streak or check-in landing mid-drag is never reverted.
  const patch = writeProfileHeaderFocus({}, focus)
  const profileId = (me as { id: string }).id
  const { error } = 'headerFocal' in patch
    ? await mergeProfileMeta(supabase, profileId, { headerFocal: patch.headerFocal })
    : await removeProfileMetaKeys(supabase, profileId, ['headerFocal'])
  if (error) throw new Error(error)

  revalidatePath('/settings/profile')
  const handle = (me as { handle?: string }).handle
  if (handle) revalidatePath(`/people/${handle}`) // the member's own public profile, so the reposition shows at once
}

// The AVATAR focal point — where the profile photo sits inside its round crop. Same debounced, self-scoped
// read-modify-write as setProfileHeaderFocus, but on the `avatarFocal` meta key. Lets a member drag to
// reframe an EXISTING photo (not only a fresh upload). Mirrors setProfileHeaderFocus exactly. The focus is
// ALSO mirrored into avatar_url's #fp fragment (ADR-829), so every surface that only selects avatar_url
// (nav chips, PersonCard, post authors, rosters, CRM lists) renders the chosen crop with no extra join.
export async function setProfileAvatarFocus(focus: string): Promise<void> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: me } = await supabase
    .from('profiles')
    .select('id, handle, meta, avatar_url')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!me) throw new Error('Profile not found')

  // 2026-09-05 (scan2 L6-09): same shape as setProfileHeaderFocus: the helper over an empty base says
  // merge-or-delete `avatarFocal`, and ONLY that key is written. The avatar_url mirror is a top-level
  // column outside the RPC's allowlist, so it is a second, checked update once the meta write landed.
  const patch = writeProfileAvatarFocus({}, focus)
  const profileId = (me as { id: string }).id
  const { error } = 'avatarFocal' in patch
    ? await mergeProfileMeta(supabase, profileId, { avatarFocal: patch.avatarFocal })
    : await removeProfileMetaKeys(supabase, profileId, ['avatarFocal'])
  if (error) throw new Error(error)
  const currentAvatar = (me as { avatar_url?: string | null }).avatar_url
  if (currentAvatar) {
    const { error: avatarErr } = await supabase
      .from('profiles')
      .update({ avatar_url: withAvatarFocusFragment(currentAvatar, focus) })
      .eq('auth_user_id', user.id)
    if (avatarErr) throw new Error(avatarErr.message)
  }

  revalidatePath('/settings/profile')
  const handle = (me as { handle?: string }).handle
  if (handle) {
    revalidatePath(`/people/${handle}`)
    revalidatePath(`/spotlight/${handle}`) // the public Spotlight draws the same photo, and is cached
  }
}

// Avatar/header upload runs on the server (not the browser client) because the
// browser client often has no session under SSR-cookie auth, which makes the
// storage write run as `anon` and fail the owner-INSERT RLS policy. Here the auth
// user id is resolved from the verified session, so the write always authorizes.
export async function uploadProfileImageAction(formData: FormData): Promise<string> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const file = formData.get('file')
  if (!(file instanceof Blob)) throw new Error('No image provided.')
  const kind = formData.get('kind') === 'header' ? 'header' : 'avatar'
  const contentType = file.type || 'image/jpeg'
  const bytes = new Uint8Array(await file.arrayBuffer())
  return uploadProfileImage(user.id, bytes, contentType, kind)
}

export async function updateProfile(data: {
  displayName: string
  handle: string
  bio: string
  /** The avatar: a valid URL to set it, `null` to explicitly CLEAR it (the Remove control), or `''`/an
   *  unverifiable URL to leave the stored value untouched (so a legacy/OAuth avatar is never wiped). */
  avatarUrl: string | null
  headerImageUrl?: string
  /** Loom id beside the header url (HYG-068). Cleared when the url is cleared or replaced without an id. */
  headerImageAssetId?: string | null
  /** The header banner FOCAL POINT (CSS object-position "x% y%"), stored on profiles.meta.headerFocal. */
  headerFocal?: string
  /** The avatar FOCAL POINT (CSS object-position "x% y%"), stored on profiles.meta.avatarFocal. */
  avatarFocal?: string
  /** The header overlay style ('none' | 'shadow' | 'fade') + optional color, stored on profiles.meta. */
  headerOverlayStyle?: string
  headerOverlayColor?: string | null
  phone?: string
  city?: string
  website?: string
  /** A picked city also sets the member's home location (powers "near you"). */
  home?: { lat: number; lng: number; label: string } | null
}) {
  const phone = (data.phone ?? '').trim().slice(0, 40)
  const city = (data.city ?? '').trim().slice(0, 120)
  // Only an address that can be a link is kept (LIVE-4836); the form says so before it gets here.
  const typedWebsite = (data.website ?? '').trim().slice(0, 200)
  const website = safeWebsite(typedWebsite) ? typedWebsite : ''

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  // The address the public Spotlight is cached under now, before a handle change moves it.
  const { data: before } = await supabase.from('profiles').select('handle').eq('auth_user_id', user.id).maybeSingle()
  const { displayName, handle, bio, avatarUrl } = sanitizeProfileInput({
    displayName: data.displayName,
    handle: data.handle,
    bio: data.bio,
    avatarUrl: data.avatarUrl ?? undefined,
  }, before?.handle)

  // Handle-uniqueness check spans rows the caller can't see under RLS, so it
  // needs the service role. The actual UPDATE runs under the user's session
  // so the `profiles: self update` policy enforces auth_user_id ownership.
  {
    const admin = createAdminClient()
    const { data: taken } = await admin
      .from('profiles')
      .select('id')
      .eq('handle', handle)
      .neq('auth_user_id', user.id)
      .maybeSingle()
    if (taken) throw new Error('That handle is already taken.')
  }

  const update: Database['public']['Tables']['profiles']['Update'] = {
    display_name: displayName,
    handle,
    bio: bio || null,
    phone: phone || null,
    city: city || null,
    website: website || null,
  }
  // Avatar: an explicit null CLEARS it (the Remove control); a valid (sanitized) URL SETS it; an empty or
  // unverifiable value leaves the stored avatar untouched, so an unrelated save never wipes a legacy/OAuth
  // (non-Supabase) avatar the sanitizer can't verify.
  if (data.avatarUrl === null) {
    update.avatar_url = null
  } else if (avatarUrl) {
    update.avatar_url = avatarUrl
  }
  // Header banner: url is the cache, header_image_asset_id is the Loom truth (HYG-068). A write
  // that changes the url without an id MUST clear the companion, or the id would point at a
  // different picture. home_* still ride a cast (not in the generated types yet).
  if (data.headerImageUrl !== undefined) {
    const header = data.headerImageUrl.trim() || null
    update.header_image_url = header
    update.header_image_asset_id = header ? (data.headerImageAssetId ?? null) : null
  }
  if (data.home && Number.isFinite(data.home.lat) && Number.isFinite(data.home.lng)) {
    const u = update as Record<string, unknown>
    u.home_lat = data.home.lat
    u.home_lng = data.home.lng
    u.home_label = data.home.label.slice(0, 160)
  }
  // Header + avatar focal points live on the meta jsonb bag (no column) — one read-modify-write so both
  // isolated keys are set/dropped without disturbing any other meta key. The writers normalize (defense in
  // depth) and drop the centered default so a plain profile stays sparse. Combined into a single meta write
  // so the second key can't clobber the first.
  // 2026-09-05 (scan2 L6-09): "one read-modify-write" above is retired. The helpers run over an EMPTY
  // base to learn which of the touched keys should be set and which dropped (their centered / 'none'
  // defaults), and ONLY those keys are merged or removed server-side AFTER the column update below
  // lands. No sibling meta key is ever carried back from a read.
  let metaPatch: Record<string, unknown> | null = null
  let metaDrop: string[] = []
  let metaProfileId: string | null = null
  if (data.headerFocal !== undefined || data.avatarFocal !== undefined || data.headerOverlayStyle !== undefined) {
    const { data: cur } = await supabase
      .from('profiles')
      .select('id, avatar_url')
      .eq('auth_user_id', user.id)
      .maybeSingle()
    metaProfileId = (cur as { id?: string } | null)?.id ?? null
    let patch: Record<string, unknown> = {}
    const touched: string[] = []
    if (data.headerFocal !== undefined) {
      patch = writeProfileHeaderFocus(patch, data.headerFocal)
      touched.push('headerFocal')
    }
    if (data.avatarFocal !== undefined) {
      patch = writeProfileAvatarFocus(patch, data.avatarFocal)
      touched.push('avatarFocal')
    }
    if (data.headerOverlayStyle !== undefined) {
      patch = writeProfileOverlay(patch, data.headerOverlayStyle, data.headerOverlayColor ?? null)
      touched.push('headerOverlayStyle', 'headerOverlayColor')
    }
    metaPatch = patch
    metaDrop = touched.filter((k) => !(k in patch))
    // Mirror the avatar focal into the stored URL's #fp fragment (ADR-829): the base is the
    // URL this save is setting, else the stored one. Cleared avatars (null) carry nothing.
    if (data.avatarFocal !== undefined) {
      const baseUrl =
        typeof update.avatar_url === 'string'
          ? update.avatar_url
          : update.avatar_url === null
            ? null
            : ((cur as { avatar_url?: string | null } | null)?.avatar_url ?? null)
      if (baseUrl) update.avatar_url = withAvatarFocusFragment(baseUrl, data.avatarFocal)
    }
  }

  const { error } = await supabase
    .from('profiles')
    .update(update)
    .eq('auth_user_id', user.id)

  if (error) {
    if (error.code === '23505') throw new Error('That handle is already taken.')
    throw new Error(error.message)
  }

  if (metaPatch && metaProfileId) {
    if (Object.keys(metaPatch).length) {
      const { error: metaErr } = await mergeProfileMeta(supabase, metaProfileId, metaPatch)
      if (metaErr) throw new Error(metaErr)
    }
    if (metaDrop.length) {
      const { error: dropErr } = await removeProfileMetaKeys(supabase, metaProfileId, metaDrop)
      if (dropErr) throw new Error(dropErr)
    }
  }

  revalidatePath('/settings/profile')
  revalidatePath('/feed')
  revalidatePath('/people')
  revalidatePath(`/people/${handle}`) // the member's own public profile, so a new avatar/header shows at once
  // The public Spotlight draws the name, photo and bio and is cached for an hour. After a handle change the
  // page at the old address goes too, so it never keeps showing the member under a handle they gave up.
  revalidatePath(`/spotlight/${handle}`)
  if (before?.handle && before.handle !== handle) {
    revalidatePath(`/people/${before.handle}`)
    revalidatePath(`/spotlight/${before.handle}`)
  }
  revalidatePath('/admin/growth') // contact edits reflect in the CRM tab
}
