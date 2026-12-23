import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import type { PlayerRecording } from '@/components/airwaves/player'
import { accessInForce, recordingAccessDecision, restrictedDeliveryVerified } from './entitlement'
import { getRecordingById } from './recordings'
import { getAssetMeta, type AssetMeta } from './shows'
import {
  canViewRecording,
  isRecordingPublic,
  isRecordingRestricted,
  mediaDoorPath,
  mediaLinkTtlSeconds,
  type MediaKind,
  type Recording,
} from './types'

// Airwaves P1 — the PLAYBACK RESOLVER (ADR-608). The single server seam that turns a Recording id into a
// gated player payload for the embed block (§6a) and the library/host surfaces. It composes three reads and
// the pure gate:
//   1. the Recording row (metadata + the gate: visibility + owning space),
//   2. the Loom file url (library_assets.url via loom_asset_id — the actual media src),
//   3. the viewer's membership of the owning Space (is_space_member analog), then
//   4. canViewRecording (lib/airwaves/types, unit-tested): a private Recording needs membership.
//
// It NEVER hands a media url to an un-entitled viewer — a walled Recording resolves to `locked`, so the
// client island renders a locked card, never a playable src (the §6a fail-safe). Service-role reads
// (the three Airwaves tables + library_assets are RLS deny-all), so this is server-only.
//
// ONE RULE, TWO DOORS. `authorizePlayback` below is the only place that decides whether a listener
// may play a Recording. The player payload (resolveRecordingForViewer) and the media door
// (resolveMediaRedirect, app/api/airwaves/media) both ask it on EVERY request, so a refund, an
// expiry, a removed seat or a withdrawal takes effect on the next request and not when a page or a
// podcast app next refreshes. Neither door returns the file's storage address in a payload: the
// payload carries the door path, and only the door redirects to the file.

// eslint-disable-next-line no-restricted-syntax -- library_assets isn't in lib/database.types.ts yet (untyped seam, ADR-246)
const db = () => createAdminClient() as unknown as SupabaseClient

/** Why a listener is walled: they are not a member of the Space, or the Recording needs paid or
 *  entitled access they do not hold right now. */
type PlaybackRefusal = 'members' | 'access'

/** The outcome of resolving a Recording for a viewer: a playable payload, a locked wall, or a miss.
 *  `reason` is set only for a paid or entitled Recording, so the wall can say so. */
type RecordingResolution =
  | { status: 'ok'; recording: PlayerRecording }
  | { status: 'locked'; title: string; mediaKind: MediaKind; reason?: 'access' }
  | { status: 'missing' }

/** The owning Space's gate row + display name (untyped seam). */
type SpaceRow = {
  id: string
  slug: string | null
  status: string | null
  owner_profile_id: string | null
  entitlements: unknown
  name: string | null
  brand_name: string | null
}

async function loadSpaceRow(spaceId: string): Promise<SpaceRow | null> {
  try {
    const { data } = await db()
      .from('spaces')
      .select('id, slug, status, owner_profile_id, entitlements, name, brand_name')
      .eq('id', spaceId)
      .maybeSingle()
    return (data as SpaceRow | null) ?? null
  } catch {
    return null
  }
}

/** Is this Episode's Show live on the public feed right now? Any miss reads as no. */
async function showIsPublic(showId: string, spaceId: string): Promise<boolean> {
  try {
    const { data } = await db()
      .from('podcast_shows')
      .select('id, space_id, status, feed_visibility')
      .eq('id', showId)
      .maybeSingle()
    const show = data as { space_id?: unknown; status?: unknown; feed_visibility?: unknown } | null
    return !!show && show.space_id === spaceId && show.status === 'published' && show.feed_visibility === 'public'
  } catch {
    return false
  }
}

type PlaybackAuthorization =
  | { status: 'ok'; recording: Recording; asset: AssetMeta; accessEnd: string | null; spaceName: string | undefined }
  | { status: 'locked'; reason: PlaybackRefusal; recording: Recording }
  | { status: 'missing' }

/**
 * THE PLAYBACK RULE. May this viewer play this Recording right now? Asked on every request; nothing
 * here is cached or remembered. In order:
 *   1. The Recording and its Space exist. An editor of the owning Space passes every later check
 *      except the file itself (they manage the item).
 *   2. The Space is active and visible to the viewer (a private or suspended Space plays nothing to
 *      an outsider).
 *   3. Visibility: `Anyone` plays for all, `Members` and `Private` need a current seat in the Space.
 *   4. An Episode played by a non-member must be live on the public feed: published, in a published
 *      Show whose feed is public. This is what makes a feed address that was shared earlier stop.
 *   5. A priced or entitled Recording needs a current decision from the entitlement boundary
 *      (lib/airwaves/entitlement.ts) AND verified private delivery of the file (same file). Refunded,
 *      expired, unreadable or not yet verified all read as no.
 *   6. The file is still usable (not protected, archived or past its licence).
 * FAIL-SAFE: any read miss walls the Recording.
 */
async function authorizePlayback(
  recordingId: string,
  viewerProfileId: string | null | undefined,
  now: Date = new Date(),
): Promise<PlaybackAuthorization> {
  const rid = (recordingId ?? '').trim()
  if (!rid) return { status: 'missing' }

  const recording = await getRecordingById(rid)
  if (!recording) return { status: 'missing' }

  const space = await loadSpaceRow(recording.spaceId)
  if (!space) return { status: 'missing' }

  // Membership of the owning Space (the is_space_member analog): owner / admin / editor / active member all
  // resolve to a non-null role or canEditProfile. Read fresh on every request, so a removed seat stops here.
  const viewer = (viewerProfileId ?? '').trim() || null
  let isMember = false
  let canEdit = false
  try {
    const caps = await getSpaceCapabilities(
      { id: space.id, ownerProfileId: space.owner_profile_id, entitlements: space.entitlements },
      viewer,
    )
    canEdit = caps.canEditProfile === true
    isMember = caps.role != null || canEdit
  } catch {
    isMember = false
    canEdit = false
  }

  if (!canEdit) {
    if (space.status !== 'active') return { status: 'missing' }
    if (!isMember) {
      let visible = false
      try {
        visible = !!space.slug && (await getVisibleSpaceBySlug(space.slug, viewer))?.id === space.id
      } catch {
        visible = false
      }
      if (!visible) return { status: 'missing' }
    }
  }

  if (!canViewRecording(recording, isMember) || (recording.visibility !== 'public' && !isMember)) {
    return { status: 'locked', reason: 'members', recording }
  }

  if (recording.showId && !isMember) {
    if (!isRecordingPublic(recording, now)) return { status: 'missing' }
    if (!(await showIsPublic(recording.showId, recording.spaceId))) return { status: 'missing' }
  }

  let verifiedPath: string | undefined
  let accessEnd: string | null = null
  if (isRecordingRestricted(recording) && !canEdit) {
    let granted = false
    if (viewer) {
      try {
        const decision = await recordingAccessDecision({
            recordingId: recording.id,
            spaceId: recording.spaceId,
            price: recording.price,
            requiredEntitlement: recording.requiredEntitlement,
            viewerProfileId: viewer,
          })
        verifiedPath = decision.privatePath
        accessEnd = decision.expiresAt
        // Both halves, every request: commerce says yes AND the file can only leave by the door.
        granted = accessInForce(decision,now) && restrictedDeliveryVerified(decision) === true
      } catch {
        granted = false
      }
    }
    if (!granted) return { status: 'locked', reason: 'access', recording }
  }

  const asset = await getAssetMeta(recording.loomAssetId)
  if (!asset || (verifiedPath && (asset.storageBucket !== 'recordings-media' || asset.storagePath !== verifiedPath))) return { status: 'missing' }

  return { status: 'ok', recording, asset, accessEnd, spaceName: (space.brand_name || space.name || '').trim() || undefined }
}

/**
 * Does this Recording exist as far as this viewer may know? False exactly where the player and the
 * media door answer "missing": a hidden or suspended Space, an unpublished Episode or an Episode of a
 * draft or archived Show for a non-member, a file that can no longer be used. A walled Recording (a
 * Members or paid one) still exists. Surfaces that act on a Recording without playing it, such as
 * ratings, ask this so they cannot confirm or annotate something the viewer cannot reach.
 */
export async function recordingReachable(
  recordingId: string,
  viewerProfileId: string | null | undefined,
): Promise<boolean> {
  return (await authorizePlayback(recordingId, viewerProfileId)).status !== 'missing'
}

/**
 * Resolve a Recording to a gated player payload for a viewer. Returns `ok` with a PlayerRecording when
 * the viewer may play it, `locked` when it is walled, or `missing` when the Recording / its file is
 * gone or withdrawn. The payload's `src` is the media door, which asks the same rule again when the
 * player requests the file.
 */
export async function resolveRecordingForViewer(
  recordingId: string,
  viewerProfileId: string | null | undefined,
): Promise<RecordingResolution> {
  const result = await authorizePlayback(recordingId, viewerProfileId)
  if (result.status === 'missing') return { status: 'missing' }
  const { recording } = result
  if (result.status === 'locked') {
    return result.reason === 'access'
      ? { status: 'locked', title: recording.title, mediaKind: recording.mediaKind, reason: 'access' }
      : { status: 'locked', title: recording.title, mediaKind: recording.mediaKind }
  }

  const chapters = recording.chapters?.length
    ? recording.chapters.map((c) => ({ startSec: Math.max(0, Math.round(c.startMs / 1000)), title: c.title }))
    : undefined

  const payload: PlayerRecording = {
    id: recording.id,
    kind: recording.mediaKind,
    src: mediaDoorPath(recording.id, result.asset.mime),
    title: recording.title,
    durationSec: recording.durationSeconds ?? undefined,
    chapters,
    transcript: recording.transcript ?? undefined,
    downloadable: false, // P1: no download control (owner-allowed downloads land in P2).
    spaceName: result.spaceName,
  }
  return { status: 'ok', recording: payload }
}

/**
 * THE MEDIA DOOR's answer: where to send this request for the file, or null to refuse it. Applies the
 * playback rule for this viewer first. On a pass it mints a short-lived signed link when the file's
 * bucket and path are known (so the address handed out expires), and falls back to the stored address
 * when signing is not possible, except for a paid or entitled Recording, which is refused instead. The link's life is bounded by mediaLinkTtlSeconds. Never store or
 * cache what this returns.
 */
export async function resolveMediaRedirect(
  recordingId: string,
  viewerProfileId: string | null | undefined,
): Promise<string | null> {
  const result = await authorizePlayback(recordingId, viewerProfileId)
  if (result.status !== 'ok') return null
  const { asset, recording } = result
  if (asset.storageBucket && asset.storagePath) {
    try {
      const ttl = isRecordingRestricted(recording)
        ? Math.min(60, result.accessEnd === null ? 60 : Math.floor((Date.parse(result.accessEnd)-Date.now())/1000))
        : mediaLinkTtlSeconds(recording.durationSeconds)
      if (!(ttl>0)) return null
      const { data } = await db()
        .storage.from(asset.storageBucket)
        .createSignedUrl(asset.storagePath, ttl)
      if (data?.signedUrl) return data.signedUrl
    } catch {
      // Fall through to the stored address.
    }
  }
  // The stored address never expires. A paid or entitled Recording is never sent to it, for anyone:
  // if a short-lived link cannot be made, the request is refused and can be tried again.
  if (isRecordingRestricted(recording) || recording.visibility !== 'public' ||
    asset.url.includes('/storage/v1/object/public/recordings-media/')) return null
  return asset.url
}
