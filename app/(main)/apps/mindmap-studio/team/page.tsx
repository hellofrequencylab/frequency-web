import type { Metadata } from 'next'
import { LocalTime } from '@/components/ui/local-time'
import Link from 'next/link'
import { requireProfileId } from '@/lib/auth'
import { FocusTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { MindmapStudio } from '@/components/mindmap-studio/studio'
import { SharedMapView } from '@/components/mindmap-studio/shared-view'
import { teamMaps } from '@/lib/mindmap-studio/private-maps'
import { listSeatedSpaces } from '@/lib/spaces/operated'

export const metadata: Metadata = { title: 'Maps shared with my Spaces', robots: { index: false, follow: false } }

const studio = '/apps/mindmap-studio'
const here = studio + '/team'
const openStudio = <Button asChild variant="secondary"><Link href={studio}>Open Mindmap Studio</Link></Button>

/** Maps other members, or you, have shared with a Space whose team you are on. Each opens to view, or
 * in the editor where the owner lets the team edit. Which
 * Spaces to show comes from the signed-in person's own seats, and teamMaps checks each seat again. */
export default async function TeamMapsPage({ searchParams }: {
  searchParams: Promise<{ space?: string | string[]; map?: string | string[] }>
}) {
  const profileId = await requireProfileId()
  const { space, map } = await searchParams
  if (space !== undefined || map !== undefined) {
    const found = typeof space === 'string' && typeof map === 'string' ? await teamMaps(space, map) : null
    const [item] = found?.state === 'ready' ? found.maps : []
    return (
      <FocusTemplate width="full" back={{ href: here, label: 'Shared maps' }}
        title={item ? item.title : 'This map is not available'}
        description={item && found?.state === 'ready' ? 'Shared with the team of ' + found.space.name + '.' : 'It may no longer be shared, or you may not be on that Space\'s team.'}>
        {item && found?.state === 'ready' && (item.edit
          ? <MindmapStudio key={item.mapId} profileId={profileId} team={{ space: found.space, mapId: item.mapId, map: item.map, head: item.edit }} />
          : <SharedMapView map={item.map} savedAt={item.savedAt} space={found.space.name} />)}
      </FocusTemplate>
    )
  }
  const lists = await Promise.all((await listSeatedSpaces(profileId)).map(s => teamMaps(s.id)))
  const ready = lists.flatMap(l => l.state === 'ready' && l.maps.length ? [l] : [])
  const failed = lists.some(l => l.state === 'unavailable')
  return (
    <FocusTemplate width="wide" back={{ href: studio, label: 'Mindmap Studio' }} title="Maps shared with my Spaces" accent
      description="Open a map to view it, or to edit it where its owner allows that.">
      <div className="space-y-6">
        {failed && <p role="alert" className="text-body-sm">Some shared maps could not be read just now. Try again in a moment.</p>}
        {ready.map(l => <section key={l.space.id} aria-label={'Maps shared with ' + l.space.name} className="space-y-3">
          <h2 className="font-semibold [overflow-wrap:anywhere]">{l.space.name}</h2>
          <ul className="space-y-3">
            {l.maps.map(m => <li key={m.mapId} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4">
              <Link className="min-h-11 max-w-full py-2.5 font-semibold text-primary underline [overflow-wrap:anywhere]"
                href={here + '?space=' + l.space.id + '&map=' + m.mapId}>{m.title}</Link>
              <span className="text-meta text-muted">{m.edit ? 'Team can edit' : 'View only'} · Saved <LocalTime iso={m.savedAt} /></span>
            </li>)}
          </ul>
        </section>)}
        {!ready.length && !failed && <EmptyState title="No shared maps yet"
          description="In My maps, choose Share with a Space on a saved map. Everyone on that team can then open it here."
          action={openStudio} />}
      </div>
    </FocusTemplate>
  )
}
