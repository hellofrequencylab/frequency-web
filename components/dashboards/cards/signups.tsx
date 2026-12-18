import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { readNewMembers } from '@/lib/metrics/scoreboard'
import type { CardPanel } from './types'

/** New members: accounts made by real people in the last seven days against the seven before. The one
 *  definition lives in lib/metrics (LIVE-4519): staff, our own test addresses, system accounts and sign-ups
 *  that never confirmed their email are left out, so the sign-up bot no longer reads as growth. */
export const SignupsCard: CardPanel = async () => {
  const m = await readNewMembers()
  if (!m.available || !m.comparison) {
    return <Tile label="New members"><p className="text-meta text-muted">{m.note ?? 'Not available right now.'}</p></Tile>
  }
  const { current, previous } = m.comparison
  const tone = previous !== null && current > previous ? 'good' : 'neutral'
  const left = m.rawCurrent !== null ? m.rawCurrent - current : 0
  return (
    <Tile label="New members">
      <MiniGrid>
        <MiniStat value={current.toLocaleString()} label="Last 7 days" tone={tone} href="/admin/members" />
        <MiniStat value={(previous ?? 0).toLocaleString()} label="Week before" href="/admin/members" />
      </MiniGrid>
      {left > 0 && <p className="mt-3 text-meta text-muted">{left.toLocaleString()} more {left === 1 ? 'account was' : 'accounts were'} left out: staff, tests or never confirmed.</p>}
      <Link href="/admin/members" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Members</Link>
    </Tile>
  )
}
