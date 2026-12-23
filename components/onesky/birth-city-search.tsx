'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, Search, X } from 'lucide-react'
import { searchBirthCityAction } from '@/app/(main)/apps/onesky/actions'
import { Input } from '@/components/ui/field'
import type { BirthCityPlace, BirthCityResult } from '@/lib/onesky/birth-city-search'

// The birth city field for OneSky. What is typed goes to Frequency's own server action and nowhere else:
// this file makes no request of its own. The text is kept in this component only, the browser is told not
// to remember, complete or spell-check it, and it never enters the address.
export const SEARCH_DELAY_MS = 300
const MAX = 80
type Problem = Exclude<BirthCityResult['status'], 'ok'>
type View = { kind: 'idle' } | { kind: 'searching' } | { kind: 'found'; places: BirthCityPlace[] } | { kind: 'problem'; status: Problem }
const PROBLEM: Record<Problem, string> = {
  invalid: 'Use the name of a city or town, up to 80 letters.',
  limited: 'Too many searches. Wait a minute, then try again.',
  denied: 'Sign in again to search for a city.',
  unavailable: 'City search is not available right now.',
}

export function BirthCitySearch({ value, onPick, placeholder = 'Search the city or town', search = searchBirthCityAction }: {
  value?: string | null
  onPick: (place: BirthCityPlace) => void
  placeholder?: string
  search?: (query: string) => Promise<BirthCityResult>
}) {
  const [q, setQ] = useState(value ?? '')
  const [view, setView] = useState<View>({ kind: 'idle' })
  const [open, setOpen] = useState(false)
  const [attempt, retry] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const typed = useRef(false) // a saved city shown on arrival, or one just picked, is not searched again
  const now = useRef(false) // Try again skips the typing pause

  useEffect(() => {
    if (!typed.current) return
    const term = q.trim()
    let live = true
    const timer = setTimeout(() => {
      if (term.length < 2) { setView({ kind: 'idle' }); setOpen(false); return }
      setView({ kind: 'searching' })
      search(term).then(
        result => result.status === 'ok' ? { kind: 'found' as const, places: result.places } : { kind: 'problem' as const, status: result.status },
        () => ({ kind: 'problem' as const, status: 'unavailable' as const }),
      ).then(next => {
        if (!live) return
        setView(next)
        setOpen(next.kind === 'found')
      })
    }, now.current ? 0 : SEARCH_DELAY_MS)
    now.current = false
    return () => { live = false; clearTimeout(timer) }
  }, [q, attempt, search])

  useEffect(() => {
    const away = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [])

  const found = view.kind === 'found' ? view.places : []
  const note = view.kind === 'searching' ? 'Searching…'
    : view.kind === 'found' && !found.length ? 'No city or town matched. Check the spelling, or try a larger town nearby.' : ''
  return (
    <div ref={box} className="relative">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-subtle" />
      <Input
        type="text" value={q} maxLength={MAX} placeholder={placeholder} aria-label={placeholder}
        autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="search"
        className="pl-9 pr-9"
        onChange={event => { typed.current = true; setQ(event.target.value) }}
        onFocus={() => found.length > 0 && setOpen(true)}
        onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
      />
      {view.kind === 'searching' ? <Loader2 aria-hidden="true" className="absolute right-3 top-3.5 h-4 w-4 animate-spin text-subtle" />
        : q ? <button type="button" aria-label="Clear the search" className="absolute right-3 top-3.5" onClick={() => { typed.current = true; setQ('') }}>
          <X aria-hidden="true" className="h-4 w-4 text-subtle hover:text-text" />
        </button> : null}
      {open && found.length > 0 && (
        <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-control border border-border bg-surface lift-3">
          {found.map(place => (
            <li key={place.label}>
              <button type="button" className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-body-sm text-text hover:bg-surface-elevated"
                onClick={() => { typed.current = false; onPick(place); setQ(place.label); setOpen(false); setView({ kind: 'idle' }) }}>
                <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-primary-strong" />
                <span className="truncate">{place.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-1 text-meta text-muted empty:hidden">{note}</p>
      {view.kind === 'problem' && (
        <p role="alert" className="mt-1 text-meta text-warning">
          {PROBLEM[view.status]}{' '}
          {(view.status === 'unavailable' || view.status === 'limited') && (
            <button type="button" className="font-semibold underline" onClick={() => { typed.current = true; now.current = true; retry(n => n + 1) }}>Try again</button>
          )}
        </p>
      )}
    </div>
  )
}
