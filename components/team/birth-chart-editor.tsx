'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Lock } from 'lucide-react'
import { saveTeamBirthAction } from '@/app/(main)/team/birth-actions'
import { isError } from '@/lib/action-result'
import { sunSign, SIGN_INFO } from '@/lib/astrology/signs'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { LocationAutocomplete } from '@/components/admin/location-autocomplete'

type BirthPlace = { label: string; lat: number; lng: number }

// THE BIRTH CHART EDITOR ON A TEAM PROFILE (owner 2026-12-16; LIVE-4095). Birth date, birth time (or "I don't know
// it"), birth city and the astrology switch, saved together so the chart always matches the details. On /team a
// teammate edits their own; on /admin/team/person/<id> an admin edits one for a teammate. The details are private:
// only the person and admins ever see them here. Everywhere else shows the reading, never the details.
export function BirthChartEditor({
  targetId,
  subject,
  initial,
}: {
  targetId: string
  /** null when the person edits their own; their first name when an admin edits for them. */
  subject: string | null
  initial: { optIn: boolean; date: string; time: string; place: BirthPlace | null }
}) {
  const router = useRouter()
  const self = subject === null
  const [optIn, setOptIn] = useState(initial.optIn)
  const [date, setDate] = useState(initial.date)
  const [time, setTime] = useState(initial.time)
  const [timeUnknown, setTimeUnknown] = useState(Boolean(initial.date) && !initial.time)
  const [place, setPlace] = useState<BirthPlace | null>(initial.place)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  const sign = sunSign(date)
  const whose = self ? 'your' : `${subject}'s`

  function save(clear = false) {
    setSaved(null)
    setError(null)
    start(async () => {
      const res = await saveTeamBirthAction({
        targetId,
        astrologyOptIn: optIn,
        birthDate: clear ? '' : date,
        birthTime: clear || timeUnknown ? '' : time,
        birthPlace: clear ? null : place,
      })
      if (isError(res)) {
        setError(res.error)
        return
      }
      if (clear) {
        setDate('')
        setTime('')
        setTimeUnknown(false)
        setPlace(null)
      }
      setSaved(clear ? 'Birth details removed.' : 'Saved. The chart is updated.')
      router.refresh()
    })
  }

  return (
    <section id="birth-chart" aria-labelledby="birth-chart-h" className="scroll-mt-24 rounded-card border border-border bg-surface p-5">
      <h2 id="birth-chart-h" className="font-display text-lead text-text">{self ? 'Your birth chart' : `${subject}'s birth chart`}</h2>
      <p className="mt-1 text-body-sm text-muted">
        {self
          ? 'Your birth date gives your signs. Add your birth time and city for your Rising sign, houses, Midheaven and Human Design.'
          : `The birth date gives ${subject}'s signs. Add the birth time and city for Rising, houses, Midheaven and Human Design.`}
      </p>

      <div className="mt-4 flex items-start justify-between gap-3 border-t border-border pt-4">
        <div className="min-w-0">
          <p className="text-body-sm font-semibold text-text">Use astrology on the Team</p>
          <p className="text-meta text-muted">
            {self ? 'Your chart reading shows on your team profile and in Work match.' : `${subject}'s chart reading shows on their team profile and in Work match.`}
          </p>
        </div>
        <Switch checked={optIn} onCheckedChange={(v) => setOptIn(v)} aria-label="Use astrology on the Team" />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-[auto_auto_1fr]">
        <div>
          <label htmlFor={`birth-date-${targetId}`} className="block text-meta font-medium text-text">Birth date</label>
          <div className="mt-1.5 flex items-center gap-2">
            <Input
              id={`birth-date-${targetId}`}
              type="date"
              value={date}
              min="1900-01-01"
              max="2025-12-31"
              onChange={(e) => setDate(e.target.value)}
              className="!w-auto"
            />
          </div>
          {sign ? <p className="mt-1 text-meta text-muted">{SIGN_INFO[sign].symbol} {SIGN_INFO[sign].label} Sun</p> : null}
        </div>
        <div>
          <label htmlFor={`birth-time-${targetId}`} className="block text-meta font-medium text-text">Birth time</label>
          <Input
            id={`birth-time-${targetId}`}
            type="time"
            value={timeUnknown ? '' : time}
            disabled={timeUnknown}
            onChange={(e) => setTime(e.target.value)}
            className="mt-1.5 !w-auto"
          />
          <Checkbox
            className="mt-2"
            label="I don't know the time"
            checked={timeUnknown}
            onChange={(e) => setTimeUnknown(e.target.checked)}
          />
        </div>
        <div className="min-w-0">
          <p className="text-meta font-medium text-text">Birth city</p>
          <div className="mt-1.5">
            <LocationAutocomplete
              key={place?.label ?? 'no-place'}
              value={place?.label ?? ''}
              placeholder="Search the city or town"
              onPick={(p) => setPlace(p)}
            />
          </div>
          {place ? (
            <button type="button" onClick={() => setPlace(null)} className="mt-1 text-meta text-muted underline-offset-2 hover:underline">
              Clear the city
            </button>
          ) : null}
        </div>
      </div>

      {date && !timeUnknown && time && !place ? (
        <p className="mt-3 text-meta text-warning">Add the birth city too. The time only counts with the city, so Human Design and Rising wait for it.</p>
      ) : null}

      <p className="mt-4 flex items-start gap-2 text-meta text-muted">
        <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          Private. Only {self ? 'you' : subject} and Team admins see {whose} birth details. Teammates see the reading and the birthday, never the year, time or place.
        </span>
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => save(false)} loading={pending} disabled={pending || !date}>
          Save birth chart
        </Button>
        {initial.date ? (
          <Button type="button" variant="ghost" onClick={() => save(true)} disabled={pending}>
            Remove birth details
          </Button>
        ) : null}
        <span aria-live="polite" className="text-meta">
          {error ? (
            <span className="text-danger">{error}</span>
          ) : saved ? (
            <span className="inline-flex items-center gap-1 text-success"><Check className="size-3.5" aria-hidden /> {saved}</span>
          ) : null}
        </span>
      </div>
    </section>
  )
}
