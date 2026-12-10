'use client'

// THE BUILDER VENUE SEARCH (LIVE-3482, owner 2026-12-10: "Venue should be an auto search"). "Where" on Post Your
// Event and Start a Series searches venues and addresses as people type, through the same server search the event
// editor uses (lib/geocode searchVenues -> /api/geocode/venues, Google Places first, keyless fallback). It never asks
// for the device's location: a stranger on a landing page gets North County first, where these builders are aimed.
// Typing is never blocked; a pick fills "Name, street, city", and anything typed by hand (or "Online") still saves.
import { useEffect, useId, useRef, useState } from 'react'
import { Input } from '@/components/ui/field'
import { FqIcon } from '@/components/frequency/icon'
import { searchVenues, type PlaceResult } from '@/lib/geocode'

/** North County San Diego (Encinitas), the home region these builders speak to. */
const HOME_BIAS = { lat: 33.05, lng: -117.29 }

/** A pick as the event's location line: the venue's name, then its street and city, no repeats. */
export function venueLine(p: PlaceResult): string {
  const parts = [p.name, p.street, p.city].map((x) => (x ?? '').trim()).filter(Boolean)
  const seen = new Set<string>()
  const line = parts.filter((x) => (seen.has(x.toLowerCase()) ? false : (seen.add(x.toLowerCase()), true))).join(', ')
  return line || p.label
}

export function VenueField({ id, label, value, placeholder, max, onChange }: {
  id: string
  label: string
  value: string
  placeholder?: string
  max?: number
  onChange: (v: string) => void
}) {
  const [results, setResults] = useState<PlaceResult[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const typed = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!typed.current) return
    const term = value.trim()
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      if (term.length < 3 || /^online$/i.test(term)) {
        setResults([])
        setOpen(false)
        return
      }
      const r = await searchVenues(term, ctrl.signal, HOME_BIAS)
      setResults(r.slice(0, 6))
      setActive(-1)
      setOpen(r.length > 0)
    }, 300)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [value])

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  const pick = (p: PlaceResult) => {
    typed.current = false
    onChange(venueLine(p).slice(0, max ?? 160))
    setOpen(false)
  }

  return (
    <div ref={box} className="fb-venue">
      <Input
        variant="seamless"
        id={id}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        maxLength={max}
        onChange={(e) => {
          typed.current = true
          onChange(e.target.value)
        }}
        onFocus={() => results.length > 0 && setOpen(true)}
        onKeyDown={(e) => {
          if (!open || results.length === 0) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % results.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? results.length - 1 : a - 1)) }
          else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(results[active]) }
          else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open ? (
        <ul className="fb-venue-list" id={listId} role="listbox" aria-label="Places">
          {results.map((r, i) => (
            <li key={`${r.label}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}>
                <FqIcon name="pin" size={16} />
                <span><b>{r.name ?? r.label}</b>{r.name && r.label !== r.name ? <i>{r.label}</i> : null}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
