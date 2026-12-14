import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { readNewSpaces } from './reads'
import type { CardPanel } from './types'

/** New Spaces: Spaces made in the last 30 days, and the ones that have no event yet. */
export const NewSpacesCard: CardPanel = async ({ ctx }) => {
  // Only the Janitor can open /admin/spaces (janitor-only page), so nobody else gets a link that bounces.
  const open = ctx.webRole === 'janitor'
  const spaces = await readNewSpaces()
  const quiet = spaces.filter((s) => !s.hasEvent)
  return (
    <Tile label="New Spaces" caption="Last 30 days.">
      <MiniGrid>
        <MiniStat value={spaces.length.toLocaleString()} label="New Spaces" href={open ? '/admin/spaces' : undefined} />
        <MiniStat value={quiet.length.toLocaleString()} label="No event yet" href={open ? '/admin/spaces' : undefined} />
      </MiniGrid>
      {quiet.length > 0 && (
        <ul className="mt-4 space-y-1 text-body-sm text-text">
          {quiet.slice(0, 4).map((s) => (
            <li key={s.id} className="truncate">
              {open ? <Link href={`/admin/spaces/${s.id}`} className="hover:underline">{s.name}</Link> : s.name}
            </li>
          ))}
        </ul>
      )}
      {open && <Link href="/admin/spaces" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Spaces</Link>}
    </Tile>
  )
}
