'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Input } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { saveMatchPrefsAction } from '@/app/(main)/settings/connections/match-actions'
import { isError } from '@/lib/action-result'

// Birth charts in roommate matching (ADR-2036). The member's own switch, off by default and separate from
// every other chart feature. It counts only with people who turned it on too, moves matches up or down, and
// never hides anyone. Nobody is shown a birth date, a sign or a chart.

type Birth = { date: string; time: string; place: { label: string; lat: number; lng: number } | null }

export function ChartMatching({ initialOn, birth, privateSearch }: { initialOn: boolean; birth: Birth; privateSearch: boolean }) {
  const router = useRouter()
  const [on, setOn] = useState(initialOn)
  const [date, setDate] = useState(birth.date)
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [pending, start] = useTransition()

  const save = (patch: Parameters<typeof saveMatchPrefsAction>[0], done: string, after: () => void) =>
    start(async () => {
      setNote(null)
      const res = await saveMatchPrefsAction(patch).catch(() => null)
      if (!res || isError(res)) return setNote({ text: res && isError(res) ? res.error : 'That did not save. Try again in a moment.', bad: true })
      after()
      setNote({ text: done })
      router.refresh()
    })

  // A birth time and city saved elsewhere travel with the date, so changing one never drops the others.
  const birthPatch = date !== birth.date ? { birthDate: date, birthTime: birth.time, birthPlace: birth.place } : {}

  const toggle = () => {
    if (on) return save({ housingChartOptIn: false }, 'Off. Your chart no longer counts.', () => setOn(false))
    if (!date) {
      setOn(true)
      return setNote({ text: 'Add your birth date to finish turning this on.' })
    }
    save({ housingChartOptIn: true, ...birthPatch }, 'On. It counts with people who turned it on too.', () => setOn(true))
  }

  return (
    <section className="mb-8 space-y-4 rounded-card border border-border bg-surface p-5 lift-1" aria-labelledby="chart-matching">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id="chart-matching" className="text-body font-semibold text-text">Match on birth charts</h2>
          <p className="mt-1 text-body-sm text-subtle">
            See when your chart and a possible roommate&apos;s get along. It counts for 15% of a match, and only
            when you both turn it on. It never hides anyone, and leaving it off never lowers your score.
          </p>
        </div>
        <Switch checked={on} onCheckedChange={toggle} disabled={pending} aria-label="Match on birth charts" />
      </div>

      {on && (
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="chart-birth-date" className="mb-1 block text-body-sm font-medium text-text">Your birth date</label>
            <Input id="chart-birth-date" type="date" min="1900-01-01" max="2025-12-31" value={date} onChange={(e) => setDate(e.target.value)} className="!w-auto" />
          </div>
          {date && (date !== birth.date || !initialOn) && (
            <Button type="button" variant="secondary" size="md" loading={pending} onClick={() => save({ housingChartOptIn: true, ...birthPatch }, 'Saved. Your chart now counts.', () => {})}>
              Save birth date
            </Button>
          )}
        </div>
      )}

      {on && privateSearch && (
        <p className="text-body-sm text-subtle">You are looking for a whole place to yourself, so charts do not count right now.</p>
      )}

      <p className="text-meta text-subtle">
        Nobody sees your birth date, your signs or your chart. They only see &ldquo;Your charts click&rdquo; or &ldquo;Your charts
        balance&rdquo;. More chart settings are in <Link href="/settings#matching" className="underline">Matching</Link>.
      </p>

      {birth.date &&
        (confirm ? (
          <p className="flex flex-wrap items-center gap-3 text-body-sm text-text">
            This deletes your birth details and chart everywhere on Frequency.
            <Button type="button" variant="danger" size="sm" loading={pending} onClick={() => save({ birthDate: '' }, 'Deleted.', () => { setOn(false); setDate(''); setConfirm(false) })}>Delete them</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(false)}>Keep them</Button>
          </p>
        ) : (
          <button type="button" className="text-meta text-subtle underline" onClick={() => setConfirm(true)}>Delete my birth details</button>
        ))}

      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'text-body-sm text-danger' : 'text-body-sm text-success'}>{note.text}</p>}
    </section>
  )
}
