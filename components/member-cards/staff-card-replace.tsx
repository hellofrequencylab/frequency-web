'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/field'
import { Radio } from '@/components/ui/radio'
import { findConsoleMembers } from '@/lib/devices/tag-actions'
import { readMemberCardsForStaff, replaceMemberCard, type StaffCardRow } from '@/lib/member-cards/staff-actions'

// REPLACE A LOST CARD in the CyberUnicorn console. Staff write the new card above as usual, then find
// the member here, pick the lost card and the new one, and press Replace: the lost card is switched off
// for good and the new one takes its place. Staff only; the server actions hold the gate and the
// database makes the hand-over one step, so a second press or a second console is safe. The box says
// when no member matches, when it is loading, and when a reply was lost. Copy obeys CONTENT-VOICE.

type Found = { name: string; handle: string; cards: StaffCardRow[] }

function describe(c: StaffCardRow): string {
  return `${c.label} · ${c.scope} · ${c.replaced ? 'replaced' : c.on ? 'on' : 'off'}${c.written ? '' : ' · not written yet'}`
}

export function StaffCardReplaceBox() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ name: string; handle: string }[]>([])
  const [found, setFound] = useState<Found | null>(null)
  const [lost, setLost] = useState('')
  const [fresh, setFresh] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const seq = useRef(0)
  /** The last search that came back: what was asked, and whether it failed. */
  const [searched, setSearched] = useState<{ q: string; failed: boolean } | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const q = query.trim().replace(/^@/, '')
    const mine = ++seq.current
    if (q.length < 2) return
    const t = window.setTimeout(() => {
      findConsoleMembers(q).then(
        (out) => {
          if (mine !== seq.current) return
          setHits('error' in out ? [] : out.data)
          setSearched({ q, failed: 'error' in out })
        },
        () => {
          if (mine !== seq.current) return
          setHits([])
          setSearched({ q, failed: true })
        },
      )
    }, 250)
    return () => window.clearTimeout(t)
  }, [query])

  const asked = query.trim().replace(/^@/, '')
  const shownHits = asked.length < 2 ? [] : hits
  const searchNote =
    asked.length < 2 || searched?.q !== asked || shownHits.length > 0
      ? null
      : searched.failed
        ? 'Could not search. Check your connection and try again.'
        : 'No member matches that.'

  function open(handle: string, keepNote = false) {
    if (!keepNote) setNote(null)
    setLoading(true)
    start(async () => {
      try {
        const out = await readMemberCardsForStaff(handle)
        if ('error' in out) return setNote(out.error)
        setFound(out.data)
        setLost('')
        setFresh('')
        setQuery('')
        setHits([])
      } catch {
        setNote('Could not load their cards. Check your connection and try again.')
      } finally {
        setLoading(false)
      }
    })
  }

  function replace() {
    if (!found || !lost || !fresh) return
    start(async () => {
      try {
        const out = await replaceMemberCard(found.handle, lost, fresh)
        if ('error' in out) return setNote(out.error)
        setNote(`Done. ${out.data.name}'s lost card is off for good and the new card has taken its place.`)
        open(found.handle, true)
      } catch {
        setNote('Could not confirm the replacement. Check your connection, then search for the member again before retrying.')
      }
    })
  }

  // A lost card is any card not replaced yet. A new card is on, written, and not a replacement already.
  const lostChoices = found?.cards.filter((c) => !c.replaced) ?? []
  const newChoices = found?.cards.filter((c) => c.on && c.written && !c.replaced && c.id !== lost) ?? []

  return (
    <div className="space-y-4">
      <Field label="Member" hint="Search by name or handle.">
        <Input type="search" placeholder="Find a member" value={query} onChange={(e) => setQuery(e.target.value)} />
      </Field>
      {shownHits.length > 0 && (
        <ul className="space-y-1 rounded-card border border-border bg-surface p-1">
          {shownHits.map((h) => (
            <li key={h.handle}>
              <button type="button" className="w-full rounded-control-nested px-2 py-1.5 text-left text-body-sm hover:bg-surface-elevated" onClick={() => open(h.handle)}>
                {h.name} <span className="text-muted">@{h.handle}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {searchNote && <p className="text-meta text-muted">{searchNote}</p>}
      {loading && <p className="text-meta text-muted">Loading their cards…</p>}
      {found && found.cards.length === 0 && <p className="text-body-sm text-muted">{found.name} has no cards yet.</p>}
      {found && found.cards.length > 0 && (
        <div className="space-y-4">
          <p className="text-body-sm text-text">
            {found.name} has {found.cards.length === 1 ? '1 card' : `${found.cards.length} cards`}. Write the new card first, then pick both below.
          </p>
          <CardChoice legend="Lost card" name="lost-card" cards={lostChoices} value={lost} onChange={(id) => (setLost(id), id === fresh && setFresh(''))} disabled={pending} empty="Every card here was already replaced." />
          <CardChoice legend="New card" name="new-card" cards={newChoices} value={fresh} onChange={setFresh} disabled={pending} empty="No written card that is on. Write the new card with the CyberUnicorn first." />
          <Button type="button" onClick={replace} disabled={pending || !lost || !fresh}>
            {pending && !loading ? 'Replacing…' : 'Replace lost card'}
          </Button>
          <p className="text-meta text-muted">The lost card stops working for good. This cannot be undone.</p>
        </div>
      )}
      {note && <p role="status" className="text-meta text-muted">{note}</p>}
    </div>
  )
}

function CardChoice({ legend, name, cards, value, onChange, disabled, empty }: {
  legend: string
  name: string
  cards: StaffCardRow[]
  value: string
  onChange: (id: string) => void
  disabled: boolean
  empty: string
}) {
  return (
    <fieldset className="space-y-1" disabled={disabled}>
      <legend className="text-body-sm font-bold text-text">{legend}</legend>
      {cards.length === 0 && <p className="text-meta text-muted">{empty}</p>}
      {cards.map((c) => (
        <Radio key={c.id} name={name} value={c.id} checked={value === c.id} onChange={() => onChange(c.id)}
          wrapperClassName="flex rounded-control-nested px-2 py-1.5 hover:bg-surface-elevated"
          label={<span className="tabular-nums">{describe(c)}</span>} />
      ))}
    </fieldset>
  )
}
