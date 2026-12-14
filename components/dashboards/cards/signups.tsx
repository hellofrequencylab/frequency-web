import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { readSignupWeeks } from './reads'
import type { CardPanel } from './types'

/** New people: accounts made in the last seven days against the seven before. */
export const SignupsCard: CardPanel = async () => {
  const { last7, prior7 } = await readSignupWeeks()
  const tone = last7 > prior7 ? 'good' : 'neutral'
  return (
    <Tile label="New people">
      <MiniGrid>
        <MiniStat value={last7.toLocaleString()} label="Last 7 days" tone={tone} href="/admin/members" />
        <MiniStat value={prior7.toLocaleString()} label="Week before" href="/admin/members" />
      </MiniGrid>
      <Link href="/admin/members" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Members</Link>
    </Tile>
  )
}
