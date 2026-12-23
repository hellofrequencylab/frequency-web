'use client'

import { ReportEditor } from './report-editor'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { chipClasses } from '@/components/ui/chip'
import { Select } from '@/components/ui/select'
import { BirthWheel } from '@/components/team/birth-wheel'
import { Bodygraph } from '@/components/team/bodygraph'
import type { OneskyReading } from '@/lib/onesky/reading'
import { aspectRows, centerRows, channelRows, chartReport, moonWithoutTime, placement, position, yearLabel } from '@/lib/onesky/details'

const lenses = ['Overview', 'Astrology', 'Human Design', 'Numerology', 'Chinese zodiac'] as const
type Lens = typeof lenses[number]
const panel = 'min-w-0 rounded-card bg-surface-elevated p-5 sm:p-7'
const headline = 'font-display text-lead text-text'
const note = 'mt-2 text-body-sm text-muted'

function Rows({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="mt-3 space-y-1">
      {items.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-body-sm">
          <dt className="text-muted">{label}</dt>
          <dd className="text-right font-semibold text-text">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function saveReport(reading: OneskyReading) {
  const file = new Blob([chartReport(reading)], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = 'OneSky-reading.md'
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

type Wheel = NonNullable<OneskyReading['wheel']>
function InteractiveWheel({ wheel, exact }: { wheel: Wheel; exact: boolean }) {
  const [planet, setPlanet] = useState<Wheel['planets'][number]['key'] | null>(null)
  const rows = aspectRows(wheel, planet ?? '', exact)
  return <>
    <div className={exact ? undefined : 'os-date-only'}><BirthWheel art={wheel} name="You" selection={{ active: planet, change: setPlanet }} /></div>
    <details className="mt-4 text-body-sm text-text">
      <summary className="cursor-pointer py-2.5 font-semibold">Major aspects · {wheel.aspects.length}</summary>
      <label className="mt-3 block text-meta text-muted">Filter by placement
        <Select wrapperClassName="mt-1"
          value={planet ?? ''} onChange={e => setPlanet(wheel.planets.find(p => p.key === e.target.value)?.key ?? null)}>
          <option value="">All placements</option>
          {wheel.planets.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}
        </Select>
      </label>
      <p className={note} role="status">{rows.length} {rows.length === 1 ? 'aspect' : 'aspects'}. {exact ? 'The orb shows the distance from an exact angle.' : 'Without a birth time these are a guide. The Moon is left out.'}</p>
      <Rows items={rows.map(a => [a.pair, a.aspect])} />
    </details>
  </>
}

export function OneskyExplorer({ reading, initialLens = 'Overview' }: { reading: OneskyReading; initialLens?: Lens }) {
  const [reportOpen, setReportOpen] = useState(false)
  const [lens, setLens] = useState<Lens>(initialLens)
  const { sun, moon, rising, year, yearEither, hd, body, numbers, wheel, themes, recurring, timed, approximate } = reading
  const highlights = [
    sun ? sun + ' Sun' : 'Date only',
    hd ? hd.type + ' · ' + hd.profile : 'Time needed',
    'Life Path ' + numbers.lifePath,
    year ? year.element + ' ' + year.animal : yearEither ? yearEither.map(y => y.animal).join(' or ') : 'Sky needed',
  ]
  return (
    <section aria-label="OneSky reading" className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Explore your chart">
        {lenses.map(name => (
          <button key={name} type="button" aria-pressed={lens === name} onClick={() => setLens(name)}
            className={chipClasses(lens === name, 'min-h-11')}>
            {name}
          </button>
        ))}
      </div>
      <p className="text-meta text-muted" role="status">
        {approximate ? 'Approximate birth time. The angles, Moon and Human Design may change within your time window.'
          : !timed ? 'Date only. Signs are named only when they hold for the whole day. Rising, houses and Human Design need a time and place.'
            : 'Timed chart · Tropical zodiac · Whole sign houses'}
      </p>
      {lens === 'Overview' && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className={panel}>
            <h2 className={headline}>Your four systems</h2>
            <div className="mt-3 divide-y divide-border">
              {lenses.slice(1).map((name, i) => (
                <button key={name} type="button" onClick={() => setLens(name)}
                  className="flex w-full items-center justify-between gap-3 rounded-card px-3 py-4 text-left text-body-sm text-text transition-colors hover:bg-surface focus-visible:bg-surface">
                  <span><span className="block text-meta text-muted">{name}</span>
                    <strong className="mt-1 block">{highlights[i]}</strong></span>
                  <span aria-hidden="true" className="text-primary">↗</span>
                </button>
              ))}
            </div>
          </div>
          <div className={panel}>
            <h2 className={headline}>Shared themes</h2>
            <p className={note}>These symbolic interpretations show where different traditions use similar language.</p>
            {recurring.length ? <ul className="mt-4 space-y-3">
              {recurring.map(row => (
                <li className="rounded-card bg-primary-bg p-3" key={row.theme}>
                  <strong className="capitalize text-text">{row.theme}</strong>
                  <p className="mt-1 text-meta text-muted">{row.sources.join(' · ')}</p>
                </li>
              ))}
            </ul> : <p className={note}>No themes repeat across these systems. Choose a reading to see what each one contributes.</p>}
            <details className="mt-4 text-body-sm text-text">
              <summary className="cursor-pointer py-2.5 font-semibold">See how each theme was chosen</summary>
              {themes.map(t => <p className={note} key={t.system}><strong>{t.system} · {t.factor}</strong><br />{t.themes.join(' · ')}</p>)}
              <p className={note}>A theme must occur in at least two different systems to appear above. There is no overall score.</p>
            </details>
          </div>
        </div>
      )}
      {lens === 'Astrology' && (wheel ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className={panel}>
            <h2 className={headline}>Birth chart</h2>
            <InteractiveWheel wheel={wheel} exact={timed} />
          </div>
          <div className={panel}>
            <h2 className={headline}>Placements</h2>
            <p className={note}>{[sun && sun + ' Sun', moon && moon + ' Moon', rising && rising + ' Rising'].filter(Boolean).join(' · ')}</p>
            <Rows items={[...wheel.planets.map(p => [p.name, placement(reading, p)] as [string, string]),
              ...(timed ? [] : [['Moon', moonWithoutTime(reading)] as [string, string]])]} />
            {reading.axes.length ? (
              <details className="mt-4 text-body-sm text-text">
                <summary className="cursor-pointer py-2.5 font-semibold">Four angles and twelve houses</summary>
                <Rows items={reading.axes.map(a => [a.name, position(a)])} />
                <Rows items={reading.houses.map(h => ['House ' + h.number, h.sign])} />
              </details>
            ) : null}
          </div>
        </div>
      ) : <div className={panel}>Save your birth details to calculate the sky.</div>)}
      {lens === 'Human Design' && (body && hd ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className={panel}><h2 className={headline}>Bodygraph</h2><Bodygraph art={body} name="You" /></div>
          <div className={panel}>
            <h2 className={headline}>{hd.type}</h2>
            <Rows items={[
              ['Strategy', hd.strategy], ['Authority', hd.authority], ['Profile', hd.profile], ['Definition', hd.definition],
              ['Cross gates', hd.incarnationCross.join(' · ')], ['Channels', hd.channels.join(', ') || 'None'],
              ['Defined centers', hd.definedCenters.length + ' of 9'],
            ]} />
            <details className="mt-4 text-body-sm text-text">
              <summary className="cursor-pointer py-2.5 font-semibold">Nine centers and their gates</summary>
              <p className={note}>A defined center has a complete channel. An open center has no activated gates.</p>
              <Rows items={centerRows(hd).map(c => [c.name, c.status + (c.gates.length ? ' · ' + c.gates.join(', ') : '')])} />
            </details>
            {hd.channels.length ? (
              <details className="mt-4 text-body-sm text-text">
                <summary className="cursor-pointer py-2.5 font-semibold">Explore channels</summary>
                {channelRows(hd).map(c => (
                  <details className="mt-3 rounded-card border border-border p-3" key={c.channel}>
                    <summary className="cursor-pointer py-2.5 font-semibold">{c.channel} · {c.centers}</summary>
                    {c.activations.map(a => (
                      <div key={a.gate} className="mt-3"><strong>Gate {a.gate}</strong>
                        {a.sources.map(s => <p key={s} className={note}>{s}</p>)}
                      </div>
                    ))}
                  </details>
                ))}
              </details>
            ) : null}
            <details className="mt-4 text-body-sm text-text"><summary className="cursor-pointer py-2.5 font-semibold">Activated gates and lines</summary>
              <Rows items={hd.activations.map(a => [a.body + ' · ' + a.side, a.gate + '.' + a.line])} />
            </details>
          </div>
        </div>
      ) : <div className={panel}><h2 className={headline}>A birth time is needed</h2><p className={note}>Add a local time and birth city to calculate your bodygraph. Leave the time blank if you do not know it.</p></div>)}
      {lens === 'Numerology' && (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className={panel}>
            <h2 className={headline}>Life Path {numbers.lifePath}</h2>
            <p className={note}>OneSky adds all the digits in the date first. Your total is {numbers.total}. Reduction stops at one digit or a master number of 11, 22 or 33.</p>
            <Rows items={[[ 'Birthday', numbers.birthday ], [ 'Attitude', numbers.attitude ], [ 'Maturity', numbers.maturity ], [ 'Main challenge', numbers.challenges[0] ]]} />
          </div>
          <div className={panel}>
            <h2 className={headline}>Four life stages</h2>
            <Rows items={numbers.pinnacles.map((n, i) => ['Stage ' + (i + 1), 'Pinnacle ' + n + ' · Challenge ' + numbers.challenges[i]])} />
            <p className={note}>Pinnacles use sums of the reduced date parts. Challenges use the distances between them.</p>
          </div>
        </div>
      )}
      {lens === 'Chinese zodiac' && (
        <div className={panel}>{year ? <>
          <h2 className={headline}>{year.polarity} {year.element} {year.animal}</h2>
          <p className={note}>The solar year starts at Li Chun, when the Sun reaches 315°. Around the beginning of February it may differ from a Lunar New Year calendar.</p>
          <Rows items={[[ 'Solar year', year.year ], [ 'Animal', year.animal + ' · ' + reading.animalTheme ], [ 'Element', year.element + ' · ' + reading.elementTheme ], ['Polarity', year.polarity]]} />
        </> : yearEither ? <>
          <h2 className={headline}>{yearEither.map(yearLabel).join(' or ')}</h2>
          <p className={note}>The solar year turns on this date, when the Sun reaches 315°. Add a birth time and city to know which year applies.</p>
        </> : <p>Save your birth details to calculate the solar year.</p>}</div>
      )}
      <details onToggle={e=>setReportOpen(e.currentTarget.open)} className="rounded-card bg-primary-bg px-5 py-3 text-body-sm text-text">
        <summary className="cursor-pointer py-2.5 font-semibold">Save a personal report</summary>
        <ReportEditor reading={reading} personal active={reportOpen}/>
        <p className={note}>Or save a complete Markdown report of every system, without your notes or name.</p>
        <Button type="button" variant="primarySoft" className="mt-3" onClick={() => saveReport(reading)}>
          Download report · all systems (.md)
        </Button>
      </details>
    </section>
  )
}

