import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { OneskyExplorer } from '@/components/onesky/onesky-explorer'
import { MemberChartEditor } from '@/components/profile/member-chart-editor'
import { SeasonNotes } from '@/components/team/season-notes'
import { requireProfileId } from '@/lib/auth'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { memberChart } from '@/lib/onesky/member-chart'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { isOnTeam } from '@/lib/team/profile'

export const metadata: Metadata = { title: 'Energy Matrix', robots: { index: false, follow: false } }

// One private member record, one set of sharing choices. LIVE-4403 keeps both personal routes gated.
export default async function YourChartPage() {
  if (!chartResonanceMembersOn()) notFound()
  const me = await requireProfileId()
  const [prefs, team] = await Promise.all([getMyMatchPrefs(me), isOnTeam(me)])
  const { reading, initial, chip, sky } = memberChart(prefs, team)
  return (
    <FocusTemplate eyebrow="Your chart" title="Energy Matrix" description="Generate a birth chart and Human Design bodygraph from the same birth details." width="wide">
      <div className="mb-4 flex flex-wrap items-center gap-4 text-body-sm font-semibold text-primary underline">
        <Link className="inline-flex min-h-11 items-center" href="/apps/onesky">Explore all four systems in OneSky</Link>
        {reading ? <a className="inline-flex min-h-11 items-center" href="#your-birth-details">Edit details and privacy</a> : null}
      </div>
      {reading ? (
        <div className="mb-6 space-y-4">
          <OneskyExplorer reading={reading} initialLens={reading.wheel ? 'Astrology' : 'Overview'} />
          <section aria-label="Your current sharing" className="rounded-card border border-border bg-surface p-4">
            <h2 className="font-semibold text-text">Who sees your chart?</h2>
            <p className="mt-2 text-body-sm text-muted" data-chart-chip-preview>
              {chip ? <>Profile chip · <strong>{chip}</strong></> : 'Your member profile shows no chart chip.'}
            </p>
            <p className="mt-2 text-body-sm text-muted">{initial.resonance ? 'Your chart contributes to matching with other participants.' : 'Birth Chart Resonance is off.'}</p>
            {team ? (
              <p className="mt-2 text-body-sm text-muted">
                {initial.teamSharing ? 'Your birthday and chart are visible to teammates. Team admins can also see and edit your birth details. ' : 'Your chart is hidden from the Frequency Team. '}
                <Link className="font-semibold text-primary underline" href={'/team/people/' + encodeURIComponent(me)}>Preview your Team profile</Link>
              </p>
            ) : null}
          </section>
          <SeasonNotes sky={sky} birthDate={initial.date} today={new Date().toISOString().slice(0, 10)} />
        </div>
      ) : <p className="mb-4 text-body-sm text-muted">Enable your chart below to see your reading. You can leave all sharing off.</p>}
      <MemberChartEditor initial={initial} />
    </FocusTemplate>
  )
}
