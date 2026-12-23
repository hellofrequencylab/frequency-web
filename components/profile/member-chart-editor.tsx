'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Lock } from 'lucide-react'
import { removeMyBirthDetailsAction, saveMyChartAction } from '@/app/(main)/profile/chart/actions'
import { isError } from '@/lib/action-result'
import { sunSign, SIGN_INFO } from '@/lib/astrology/signs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import { Switch } from '@/components/ui/switch'
import { BirthCitySearch } from '@/components/onesky/birth-city-search'

type BirthPlace = { label: string; lat: number; lng: number }
type TimeSure = 'exact' | 'about' | 'unknown'

// YOUR CHART EDITOR (Birth Chart Resonance M1, owner 2026-12-17; LIVE-4403). The member's own birth details, how
// sure the time is, and the three switches: use my chart, Birth Chart Resonance, and the profile chip. The two
// later switches need the first. "Remove my birth details" clears the details, both charts and every switch.
export function MemberChartEditor({
  initial,
}: {
  initial: {
    date: string
    time: string
    timeSure: TimeSure
    place: BirthPlace | null
    useChart: boolean
    resonance: boolean
    chartPublic: boolean
    teamSharing?: boolean
  }
}) {
  const router = useRouter()
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [timeSure, setTimeSure] = useState<TimeSure>(initial.timeSure)
  const [place, setPlace] = useState<BirthPlace | null>(initial.place)
  const [useChart, setUseChart] = useState(initial.useChart)
  const [resonance, setResonance] = useState(initial.resonance)
  const [teamSharing, setTeamSharing] = useState(initial.teamSharing === true)
  const [chartPublic, setChartPublic] = useState(initial.chartPublic)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const sign = sunSign(date)

  function run(remove: boolean) {
    setSaved(null)
    setError(null)
    start(async () => {
      const res = remove
        ? await removeMyBirthDetailsAction()
        : await saveMyChartAction({
            birthDate: date,
            birthTime: timeSure === 'unknown' ? '' : time,
            timeConfidence: timeSure === 'about' ? 'about' : 'exact',
            birthPlace: place,
            useChart,
            resonance,
            chartPublic,
            teamSharing,
          })
      if (isError(res)) {
        setError(res.error)
        return
      }
      if (remove) {
        setDate('')
        setTime('')
        setTimeSure('unknown')
        setPlace(null)
        setUseChart(false)
        setResonance(false)
        setChartPublic(false)
        setTeamSharing(false)
      }
      setSaved(remove ? 'Your birth details are gone.' : 'Saved. Your chart is updated.')
      router.refresh()
    })
  }

  const toggleChart = (next: boolean) => {
    setUseChart(next)
    if (!next) {
      setTeamSharing(false)
      setChartPublic(false)
      setResonance(false)
    }
  }
  const toggles: { key: string; title: string; note: string; on: boolean; set: (v: boolean) => void; needsChart: boolean }[] = [
    { key: 'use', title: 'Use my chart', note: 'Show your own reading in Energy Matrix and OneSky. You choose where else it appears.', on: useChart, set: toggleChart, needsChart: false },
    { key: 'resonance', title: 'Birth Chart Resonance', note: 'Your chart counts as one signal when Resonance suggests people near you. Only with others who turned it on too.', on: resonance, set: setResonance, needsChart: true },
    { key: 'chip', title: 'Show a chart chip on my profile', note: 'Sun, Moon, Rising and Human Design type. Never your birth date, time, place or year. With Birth Chart Resonance on too, the admins of a Space you work in can see how best to ask you on a shared project.', on: chartPublic, set: setChartPublic, needsChart: true },
  ]

  if (initial.teamSharing !== undefined) {
    toggles.push({
      key: 'team', title: 'Share with the Frequency Team',
      note: 'Team members can see your birthday without the year, chart drawings and support notes. Team admins can see and edit your full birth details. Turn this off and save to withdraw Team access.',
      on: teamSharing, set: setTeamSharing, needsChart: true,
    })
  }

  return (
    <section id="your-birth-details" aria-labelledby="your-birth-details-h" className="scroll-mt-24 rounded-card border border-border bg-surface p-5">
      <h2 id="your-birth-details-h" className="font-display text-lead text-text">Your birth details</h2>
      <p className="mt-1 text-body-sm text-muted">Your birth date gives your signs. Add your birth time and city for your Rising sign and Human Design.</p>

      {/* Wraps by the card's own width. Columns set by the window crushed the city whenever a side panel was open. */}
      <div className="mt-4 flex flex-wrap gap-4">
        <div>
          <label htmlFor="my-birth-date" className="block text-meta font-medium text-text">Birth date</label>
          <Input id="my-birth-date" type="date" value={date} min="1900-01-01" max="2025-12-31" onChange={(e) => setDate(e.target.value)} className="mt-1.5 !w-auto" />
          {sign ? <p className="mt-1 text-meta text-muted">{SIGN_INFO[sign].symbol} {SIGN_INFO[sign].label} Sun</p> : null}
        </div>
        <div>
          <label htmlFor="my-birth-time" className="block text-meta font-medium text-text">Birth time</label>
          <Input id="my-birth-time" type="time" value={timeSure === 'unknown' ? '' : time} disabled={timeSure === 'unknown'} onChange={(e) => setTime(e.target.value)} className="mt-1.5 !w-auto" />
          <fieldset className="mt-2 flex flex-col items-start gap-1">
            <legend className="sr-only">How sure is the time?</legend>
            <Radio name="time-sure" value="exact" label="Exact, from a record" checked={timeSure === 'exact'} onChange={() => setTimeSure('exact')} />
            <Radio name="time-sure" value="about" label="About right, within 90 minutes" checked={timeSure === 'about'} onChange={() => setTimeSure('about')} />
            <Radio name="time-sure" value="unknown" label="I don't know it" checked={timeSure === 'unknown'} onChange={() => setTimeSure('unknown')} />
          </fieldset>
        </div>
        <div className="w-full min-w-0 max-w-md">
          <p className="text-meta font-medium text-text">Birth city</p>
          <div className="mt-1.5">
            <BirthCitySearch key={place?.label ?? 'no-place'} value={place?.label ?? ''} onPick={(p) => setPlace(p)} />
          </div>
          {place ? (
            <button type="button" onClick={() => setPlace(null)} className="mt-1 text-meta text-muted underline-offset-2 hover:underline">Clear the city</button>
          ) : null}
        </div>
      </div>

      {date && timeSure !== 'unknown' && time && !place ? (
        <p className="mt-3 text-meta text-warning">Add your birth city too. The time only counts with the city, so Rising and Human Design wait for it.</p>
      ) : null}
      {timeSure === 'about' ? (
        <p className="mt-3 text-meta text-muted">With a time that is about right, your chip and matches only use the placements that stay the same across that window.</p>
      ) : null}

      <ul className="mt-5 divide-y divide-border border-t border-border">
        {toggles.map((t) => {
          const off = t.needsChart && !useChart
          return (
            <li key={t.key} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className={`text-body-sm font-semibold ${off ? 'text-muted' : 'text-text'}`}>{t.title}</p>
                <p className="text-meta text-muted">{t.note}</p>
              </div>
              <Switch checked={t.on && !off} disabled={off} onCheckedChange={(v) => t.set(v)} aria-label={t.title} />
            </li>
          )
        })}
      </ul>

      <p className="mt-2 flex items-start gap-2 text-meta text-muted">
        <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>{useChart && teamSharing ? 'Team sharing includes administrator access to your birth details.' : 'Your birth details stay private.'} Removing them clears your chart across Energy Matrix, OneSky and Team.</span>
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => run(false)} loading={pending} disabled={pending || !date}>Save my chart</Button>
        {initial.date ? (
          <details>
            <summary className="cursor-pointer text-body-sm font-semibold text-danger">Remove my birth details</summary>
            <p className="mt-2 text-body-sm text-muted">This clears the saved date, time, city, both charts and sharing choices.</p>
            <Button type="button" variant="danger" onClick={() => run(true)} disabled={pending}>Confirm removal</Button>
          </details>
        ) : null}
        <span aria-live="polite" className="text-meta">
          {error ? <span className="text-danger">{error}</span> : saved ? <span className="inline-flex items-center gap-1 text-success"><Check className="size-3.5" aria-hidden /> {saved}</span> : null}
        </span>
      </div>
    </section>
  )
}
