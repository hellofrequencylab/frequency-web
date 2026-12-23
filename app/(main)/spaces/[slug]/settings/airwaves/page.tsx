// Airwaves P1 — the Recordings library console (ADR-608 §6, requirement #4). A Space's owner surface for
// uploading Recordings into the Loom, managing the catalog, and choosing where each one plays. Mirrors the
// settings-page pattern (automation / qr): resolve the caller, resolve + gate the Space, feature-lock on the
// `airwaves` function, and frame the body in the FocusTemplate. A plain member (not a manager) gets a
// browse-only view of the Recordings visible to them; a non-member 404s (no existence leak). The chrome is
// auto-registered by the `/settings` pattern in page-chrome.ts, so no rail edit is needed.

import { notFound } from 'next/navigation'
import { ConsoleFocusTemplate } from '@/components/templates/console-templates'
import { getCallerProfile } from '@/lib/auth'
import { getVisibleSpaceBySlug } from '@/lib/spaces/store'
import { resolveSpaceManageAccess, getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { listRecordingsForSpace } from '@/lib/airwaves/recordings'
import { browseOnlyRecording } from '@/lib/airwaves/types'
import { listShowsForSpace, getAssetMeta } from '@/lib/airwaves/shows'
import { listAttachedRecordings } from '@/lib/airwaves/attach-actions'
import { RecordingEngagement } from '@/components/airwaves/recording-engagement'
import { SITE_URL } from '@/lib/site'
import { AirwavesConsole } from './airwaves-console'
import { consoleBack } from '@/lib/spaces/console-back'

export const metadata = { title: 'Airwaves' }

export default async function AirwavesConsolePage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const caller = await getCallerProfile()
  const viewerProfileId = caller?.id ?? null

  const space = await getVisibleSpaceBySlug(slug, viewerProfileId)
  if (!space) notFound()

  const { canManage, staffViewing } = await resolveSpaceManageAccess(space, viewerProfileId, caller?.webRole)
  const caps = await getSpaceCapabilities(space, viewerProfileId)
  const isMember = caps.role !== null
  // A manager (or staff previewer) gets the console; a plain member gets browse-only; anyone else 404s.
  if (!canManage && !staffViewing && !isMember) notFound()

  const brandName = space.brandName ?? space.name

  const featureLocked = !staffViewing && (canManage || isMember)
    ? !spaceFunctionAccess(space, 'airwaves', caps.role)
    : false
  // Airwaves is OFF for this space. A manager (never a staff previewer — featureLocked is false for them)
  // gets the locked upsell; a plain MEMBER gets nothing (404). Previously the guard only covered managers,
  // so when an owner turned Airwaves off members still fell through to the browse console below and could
  // play every non-private recording.
  if (featureLocked) {
    if (!canManage) notFound()
    return (
      <ConsoleFocusTemplate
        eyebrow={brandName}
        title="Airwaves"
        description="Turn on Airwaves for this space to host recordings and attach them anywhere."
        back={consoleBack(slug, 'programs')}
      >
        <p className="rounded-card border border-border bg-surface p-6 text-body-sm text-muted">
          Airwaves is turned off for this space. Turn it on in the module settings to start adding recordings.
        </p>
      </ConsoleFocusTemplate>
    )
  }

  const canEdit = caps.canEditProfile
  // An editor manages every field. Anyone else on this page browses: their list carries titles only,
  // and each player asks the playback rule for the rest (transcript, chapters, the file).
  const everyRecording = await listRecordingsForSpace(space.id)
  const recordings = canEdit ? everyRecording : everyRecording.map(browseOnlyRecording)
  const spaceAttachments = canEdit ? await listAttachedRecordings('space', space.id) : []

  // Airwaves P3 — the space's Shows (podcast feeds) for the owner-only Shows tab, plus each Show's
  // resolved cover-art URL (for the list + edit thumbnails) and the public podcast base for feed links.
  const shows = canEdit ? await listShowsForSpace(space.id) : []
  const coverEntries = await Promise.all(
    shows
      .filter((s) => s.coverAssetId)
      .map(async (s) => {
        const meta = await getAssetMeta(s.coverAssetId)
        return meta?.url ? ([s.id, meta.url] as const) : null
      }),
  )
  const coverUrlByShowId = Object.fromEntries(coverEntries.filter((e): e is readonly [string, string] => e !== null))
  const feedBaseUrl = `${SITE_URL}/podcasts/${slug}`

  // Airwaves P2 — ratings + discussion under each Recording, rendered server-side so the reused
  // ListingQna spine revalidates correctly. A walled private Recording renders nothing (canViewRecording).
  const revalidatePath = `/spaces/${slug}/settings/airwaves`
  const engagementByRecordingId = Object.fromEntries(
    recordings.map((r) => [
      r.id,
      <RecordingEngagement
        key={r.id}
        recording={r}
        viewerProfileId={viewerProfileId}
        isMember={isMember}
        canEdit={canEdit}
        isStaff={staffViewing}
        revalidatePath={revalidatePath}
      />,
    ]),
  )

  return (
    <ConsoleFocusTemplate
      eyebrow={brandName}
      title="Airwaves"
      description={
        canEdit
          ? 'Upload audio and video, manage your recordings, and choose where each one plays.'
          : 'The audio and video recordings shared in this space.'
      }
      width="wide"
      back={canEdit ? { href: `/spaces/${slug}/manage`, label: 'Manage' } : { href: `/spaces/${slug}`, label: brandName }}
    >
      <AirwavesConsole
        slug={slug}
        spaceId={space.id}
        recordings={recordings}
        spaceAttachments={spaceAttachments}
        canEdit={canEdit}
        engagementByRecordingId={engagementByRecordingId}
        shows={shows}
        coverUrlByShowId={coverUrlByShowId}
        feedBaseUrl={feedBaseUrl}
      />
    </ConsoleFocusTemplate>
  )
}
