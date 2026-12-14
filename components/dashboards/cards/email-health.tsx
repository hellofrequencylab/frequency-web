import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { listHeldDripEmails } from '@/lib/spaces/drip-held'
import { loadRootSpaceId } from '@/lib/spaces/store'
import { readEmailWeek } from './reads'
import type { CardPanel } from './types'

/** Email health: Frequency's own emails the email check is holding (the count the Marketing page's waiting
 *  list shows), plus bounces and complaints in the last seven days. */
export const EmailHealthCard: CardPanel = async () => {
  const rootId = await loadRootSpaceId()
  const [held, week] = await Promise.all([rootId ? listHeldDripEmails(rootId) : [], readEmailWeek()])
  return (
    <Tile label="Email health" caption={`${week.sent.toLocaleString()} sent in the last seven days.`}>
      <MiniGrid>
        <MiniStat value={held.length.toLocaleString()} label="Held by the check" tone={held.length ? 'bad' : 'good'} href="/admin/crm/marketing" />
        <MiniStat value={week.bounced.toLocaleString()} label="Bounces" tone={week.bounced ? 'bad' : 'neutral'} href="/admin/marketing/deliverability" />
        <MiniStat value={week.complained.toLocaleString()} label="Complaints" tone={week.complained ? 'bad' : 'neutral'} href="/admin/marketing/deliverability" />
      </MiniGrid>
      <Link href="/admin/crm/marketing" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Marketing</Link>
    </Tile>
  )
}
