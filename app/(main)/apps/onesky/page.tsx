import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { OneskyExplorer } from '@/components/onesky/onesky-explorer'
import { MemberChartEditor } from '@/components/profile/member-chart-editor'
import { FocusTemplate } from '@/components/templates'
import { requireProfileId } from '@/lib/auth'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { memberChart } from '@/lib/onesky/member-chart'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { isOnTeam } from '@/lib/team/profile'

export const metadata: Metadata = { title: 'OneSky', robots: { index: false, follow: false } }

export default async function OneskyPage() {
  if (!chartResonanceMembersOn()) notFound()
  const me = await requireProfileId()
  const [prefs, team] = await Promise.all([getMyMatchPrefs(me), isOnTeam(me)])
  const { reading, initial } = memberChart(prefs, team)

  return (
    <FocusTemplate back={{ href: '/apps', label: 'My apps' }} title="OneSky" description="Explore one birth chart through four traditions." width="wide">
      {reading ? <OneskyExplorer reading={reading} /> : (
        <p className="text-body-sm text-muted">Add a birth date and enable your chart below. You can keep all sharing off.</p>
      )}
      <details key={reading ? 'reading' : 'editing'} open={!reading} className="mt-6 rounded-card bg-surface-elevated px-5 py-3 sm:px-7">
        <summary className="cursor-pointer py-3 font-semibold text-text">Birth details and privacy</summary>
        <p className="mb-5 mt-1 max-w-prose text-body-sm leading-relaxed text-muted">OneSky and <Link className="underline" href="/profile/chart">Energy Matrix</Link> use the same birth details. Changes here apply to both.</p>
        <MemberChartEditor initial={initial} />
      </details>
      {team && initial.teamSharing ? (
        <Link href={'/team/people/' + encodeURIComponent(me)} className="mt-3 inline-flex min-h-11 items-center font-semibold text-primary underline">Preview your Team profile</Link>
      ) : null}
    </FocusTemplate>
  )
}
