'use client'

import Link from 'next/link'
import { useState } from 'react'
import { AMENITIES } from '@/lib/listings/types'
import { Input } from '@/components/ui/field'

// HOUSING'S FILTER PANEL (design_handoff_marketplace_redesign §3.5): a glass panel with "Rent up to $X"
// (800 to 4,500 in steps of 50) and the amenity chips. Still a plain GET form, so the filtered page
// stays a shareable URL and the server narrows the read (listHousingListings). Every selected amenity
// must match. The slider only writes `max` once it has been moved, so an untouched panel filters nothing.

const MIN = 800
const MAX = 4500

export function HousingFilters({ type, max, amenities, active }: { type: string; max: string; amenities: string[]; active: boolean }) {
  const start = Number(max) || MAX
  const [rent, setRent] = useState(Math.min(Math.max(start, MIN), MAX))
  const [touched, setTouched] = useState(!!max)
  const [picked, setPicked] = useState<string[]>(amenities)
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : [...p, slug]))
  return (
    <form method="get" className="mk-glass mk-filters" aria-label="Filter housing">
      {type && <input type="hidden" name="type" value={type} />}
      <label className="mk-range">
        <span>Rent up to ${rent.toLocaleString('en-US')}</span>
        <Input
          variant="seamless"
          className="mk-range-in"
          type="range"
          min={MIN}
          max={MAX}
          step={50}
          value={rent}
          onChange={(e) => {
            setRent(Number(e.target.value))
            setTouched(true)
          }}
          aria-label="Rent up to"
        />
        {touched && <input type="hidden" name="max" value={rent} />}
      </label>
      <div className="mk-chips" role="group" aria-label="Must have">
        {AMENITIES.map((a) => {
          const on = picked.includes(a.slug)
          return (
            <button key={a.slug} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={() => toggle(a.slug)}>
              {a.label}
            </button>
          )
        })}
        {picked.map((slug) => (
          <input key={slug} type="hidden" name="amenity" value={slug} />
        ))}
      </div>
      <div className="mk-chips">
        <button type="submit" className="btn pa sm">
          Apply
        </button>
        {active && (
          <Link className="btn sm" href="/housing">
            Clear
          </Link>
        )}
      </div>
    </form>
  )
}
