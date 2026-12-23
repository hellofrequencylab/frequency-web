import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { loadFinaleEventOptions } from '@/lib/hunts/finale-store'
import { loadTrail } from '@/lib/hunts/store'
import { TrailEditor } from '@/components/hunts/trail-editor'
import { previewReleaseAction, releaseEditionAction } from '../../edition-actions'

// THE TRAIL EDITOR (FH-013, docs/hunts/CREATOR-FLOW.md steps 2 to 5): add stops, choose the shape,
// preview as a player, publish. The draft and its revision come from the store under the owner gate
// (lib/hunts/authz.ts); a Hunt that is not the caller's to edit answers 404 like one that is not
// there. Dark until HUNTS_AUTHORING_ENABLED is on.
export const metadata: Metadata = { title: 'Edit trail', robots: { index: false } }
export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f-]{36}$/i

export default async function EditTrailPage({ params }: { params: Promise<{ id: string }> }) {
  if (!huntSwitchOn('authoring')) notFound()
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const profileId = await getMyProfileId()
  if (!profileId) redirect(`/sign-in?next=/hunts/edit/${id}`)
  const state = await loadTrail(id, { profileId })
  if (!state) notFound()
  // FH-032S: once the Trail is live, the publish step links the organiser's route health and the venue report.
  // The editor shows them the moment it publishes, so they are handed over before that too.
  const manage = huntSwitchOn('claims')
    ? { play: `/play/${encodeURIComponent(state.slug)}`, codes: `/print/trail/${id}`, ...(huntSwitchOn('rewards') ? { station: '/hunts/station' } : {}), health: `/hunts/${encodeURIComponent(state.slug)}/health`, report: `/hunts/${encodeURIComponent(state.slug)}/report` }
    : null
  // FH-044S: a Trail with a live edition releases its open draft as the next edition, so the publish
  // step carries the printed codes forward and shows who is left on the old one before the tap.
  // FH-048T: with HUNTS_EDITIONS_ENABLED off the editor keeps its plain publish.
  const edition = state.releasesEdition && huntSwitchOn('editions') ? { release: releaseEditionAction, preview: previewReleaseAction } : null
  // FH-031T: the Events this trail may end at, loaded after loadTrail authorised the caller.
  const finaleEvents = await loadFinaleEventOptions(state.huntId)
  // FH-029T: one click from the editor to the partner list.
  return <TrailEditor initial={state} manage={manage} edition={edition} finaleEvents={finaleEvents} partnersHref={`/hunts/edit/${id}/partners`} />
}
