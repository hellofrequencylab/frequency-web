import type { Metadata } from 'next'
import Link from 'next/link'
import { LocalTime } from '@/components/ui/local-time'
import { requireProfileId } from '@/lib/auth'
import { FocusTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { TaskReview } from '@/components/mindmap-studio/task-review'
import { loadTaskReview } from '@/lib/mindmap-studio/task-review'
import { heldTaskReceiver, taskReceiver } from '@/lib/mindmap-studio/task-handoff'
import { listTaskSpaces } from '@/lib/calendar/mindmap-tasks'

export const metadata: Metadata = { title: 'To-dos from a map', robots: { index: false, follow: false } }

const studio = '/apps/mindmap-studio'
const here = studio + '/to-dos'
const ways = (first?: React.ReactNode) => (
  <div className="flex flex-wrap items-center justify-center gap-3">
    {first}
    <Button asChild variant="secondary"><Link href={studio}>Open Mindmap Studio</Link></Button>
    <Button asChild variant="ghost"><Link href="/apps">My apps</Link></Button>
  </div>
)

/** Review the branches of one saved map and send chosen ones as to-dos. The member signs in
 * first (requireProfileId sends anyone else to sign-in) and only ever sees their own maps. */
export default async function MindmapToDosPage({ searchParams }: {
  searchParams: Promise<{ map?: string | string[]; idea?: string | string[] }>
}) {
  const profileId = await requireProfileId()
  const { map, idea } = await searchParams
  // Anything that is not a plain place number is treated as a map that is not there.
  const slot = map === undefined ? null : typeof map === 'string' && /^([1-9]|1\d|2[0-4])$/.test(map) ? Number(map) : Number.NaN
  const review = await loadTaskReview(profileId, slot)
  const frame = (title: string, description: React.ReactNode, back: { href: string; label: string }, children: React.ReactNode) => (
    <FocusTemplate width="wide" back={back} title={title} description={description}>{children}</FocusTemplate>
  )
  const toStudio = { href: studio, label: 'Mindmap Studio' }
  const toMaps = { href: here, label: 'Choose a map' }

  if (review.state === 'ready') {
    // Narrow before the client boundary. A stale or repeated selection never widens to all branches.
    const branches = idea === undefined ? review.branches : review.branches.filter(branch => branch.id === idea)
    if (idea !== undefined && !branches.length) {
      return frame('Branch unavailable', 'Nothing was sent to Calendar.', toStudio,
        <EmptyState variant="no-results" title="Choose a saved branch"
          description="This selection no longer matches a branch. Check your map and try again."
          action={ways(<Button asChild><Link href={here + '?map=' + review.map.slot}>Review all branches</Link></Button>)} />)
    }
    const connected = taskReceiver !== heldTaskReceiver
    // The Spaces this member may send to, read on the server for the signed-in person. Only a choice
    // comes back from the screen, and Calendar checks it again when the to-do is written.
    const spaces = connected && branches.length ? await listTaskSpaces() : undefined
    return frame('To-dos from ' + review.map.title,
      <>{idea ? 'Check the title and destination before sending this branch.' : 'Choose a branch and check its title before sending.'} Revision {review.map.revision}, saved <LocalTime iso={review.map.savedAt} />.</>,
      toMaps,
      branches.length
        ? <TaskReview key={review.map.mapId + ':' + review.map.revision + ':' + (idea ?? '')} profileId={profileId} branches={branches}
          map={{ slot: review.map.slot, mapId: review.map.mapId, title: review.map.title }}
          focus={typeof idea === 'string' ? idea : undefined} connected={connected} spaces={spaces} />
        : <EmptyState title="This map has no branches yet"
          description="Add a branch in Mindmap Studio and save the map. It will show up here."
          action={ways(<Button asChild><Link href={here}>Choose another map</Link></Button>)} />)
  }
  if (review.state === 'choose') {
    return frame('To-dos from a map', 'Choose a saved map to turn its branches into to-dos.', toStudio,
      review.maps.length
        ? <ul className="space-y-3" aria-label="Your saved maps">
          {review.maps.map(item => <li key={item.slot} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-card bg-surface p-4">
            <Link className="min-h-11 max-w-full py-2.5 font-semibold text-primary underline [overflow-wrap:anywhere]" href={here + '?map=' + item.slot}>{item.title}</Link>
            <span className="text-meta text-muted">Saved <LocalTime iso={item.savedAt} /></span>
          </li>)}
        </ul>
        : <EmptyState title="Save a map first"
          description="To-dos come from the branches of a saved map. Make one in Mindmap Studio, save it, and come back."
          action={ways()} />)
  }
  if (review.state === 'resave') {
    return frame('To-dos from ' + review.map.title, 'This map needs one more save before its branches can become to-dos.', toMaps,
      <EmptyState title="Save this map once more"
        description="It was saved before maps could be the source of a to-do. Open it in Mindmap Studio, press Save map, and come back."
        action={ways()} />)
  }
  if (review.state === 'denied') {
    return frame('To-dos from a map', 'These maps belong to a different account.', toStudio,
      <EmptyState variant="permission" title="Sign in again to see these maps"
        description="This page was opened with a different account. Sign in with the account that owns the map."
        action={ways(<Button asChild><Link href="/sign-in">Sign in</Link></Button>)} />)
  }
  if (review.state === 'missing') {
    // Removed, never saved here, or someone else's: one answer for all three.
    return frame('This map is not available', 'It may have been removed, or it is not one of your saved maps.', toMaps,
      <EmptyState variant="no-results" title="We could not find that map"
        description="Choose one of your saved maps instead."
        action={ways(<Button asChild><Link href={here}>Choose a map</Link></Button>)} />)
  }
  return frame('To-dos from a map', 'Your saved maps could not be read just now.', toStudio,
    <EmptyState variant="error" title="Your saved maps are unavailable"
      description="Nothing was changed or sent. Try again in a moment."
      action={ways(<Button asChild><Link href={slot === null || Number.isNaN(slot) ? here : here + '?map=' + slot}>Try again</Link></Button>)} />)
}
