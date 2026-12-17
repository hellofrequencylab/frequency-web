import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { Badge } from '@/components/ui/badge'
import { BirthWheel } from '@/components/team/birth-wheel'
import { Bodygraph } from '@/components/team/bodygraph'
import { MemberChartEditor } from '@/components/profile/member-chart-editor'
import { SeasonNotes } from '@/components/team/season-notes'
import { requireProfileId } from '@/lib/auth'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { chartChip, chipLine } from '@/lib/astrology/chart-chip'
import { humanDesignFromSky } from '@/lib/astrology/human-design'
import { bodygraphArt, wheelArt } from '@/lib/team/chart-art'
import { skyChartReading } from '@/lib/team/profile-core'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'

export const metadata: Metadata = { title: 'Your chart', robots: { index: false } }

// /profile/chart: YOUR CHART (Birth Chart Resonance M1, owner 2026-12-17; LIVE-4403). The member's own reading,
// birth chart wheel and Human Design bodygraph, the chip preview (what others would see), and the editor with the
// three switches. Behind CHART_RESONANCE_MEMBERS_ENABLED: off means this page does not exist.
export default async function YourChartPage() {
  if (!chartResonanceMembersOn()) notFound()
  const me = await requireProfileId()
  const prefs = await getMyMatchPrefs(me)
  const birth = prefs.birthData
  const sky = prefs.birthSky

  const reading = sky ? skyChartReading(sky, birth?.date ?? null) : null
  const chip = chipLine(chartChip(sky, birth))
  const wheel = sky ? wheelArt(sky) : null
  const hd = sky ? humanDesignFromSky(sky) : null
  const body = hd ? bodygraphArt(hd) : null

  return (
    <FocusTemplate eyebrow="You" title="Your chart" description="Your birth chart and Human Design, and how much of it you share." width="wide">
      {reading ? (
        <section aria-label="Your chart at a glance" className="mb-6 rounded-card border border-border bg-primary-bg p-5">
          <ul className="flex flex-wrap gap-1" aria-label="Chart at a glance">
            {reading.badges.map((b) => <li key={b}><Badge tone="primary" size="sm">{b}</Badge></li>)}
          </ul>
          <p className="mt-3 text-body-sm text-text" data-chart-chip-preview>
            {prefs.chartPublic && chip ? <>Your profile chip shows: <span className="font-semibold">{chip}</span></> : 'Your profile shows no chart. Turn the chip on below to share a small one.'}
          </p>
        </section>
      ) : (
        <p className="mb-6 text-body-sm text-muted">Add your birth date below to see your chart.</p>
      )}

      {prefs.astrologyOptIn ? <SeasonNotes sky={sky} birthDate={birth?.date ?? null} today={new Date().toISOString().slice(0, 10)} /> : null}

      {wheel || body ? (
        <section aria-label="Charts" className="mb-6 grid gap-6 lg:grid-cols-2">
          {wheel ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="mb-3 font-display text-lead text-text">Birth chart</h2>
              <BirthWheel art={wheel} name="You" />
            </div>
          ) : null}
          {body && hd ? (
            <div className="rounded-card border border-border bg-surface-elevated p-5">
              <h2 className="font-display text-lead text-text">Human Design</h2>
              <p className="mb-3 text-body-sm text-muted">{[hd.type, `${hd.profile} profile`, /authority/i.test(hd.authority) ? hd.authority : `${hd.authority} authority`].join(' · ')}</p>
              <Bodygraph art={body} name="You" />
            </div>
          ) : null}
        </section>
      ) : null}

      <MemberChartEditor
        initial={{
          date: birth?.date ?? '',
          time: birth?.time ?? '',
          timeSure: !birth?.time ? 'unknown' : birth.timeConfidence === 'about' ? 'about' : 'exact',
          place: birth?.place && typeof birth.place.lat === 'number' && typeof birth.place.lng === 'number'
            ? { label: birth.place.label, lat: birth.place.lat, lng: birth.place.lng }
            : null,
          useChart: prefs.astrologyOptIn,
          resonance: prefs.chartResonanceOptIn,
          chartPublic: prefs.chartPublic,
        }}
      />
    </FocusTemplate>
  )
}
