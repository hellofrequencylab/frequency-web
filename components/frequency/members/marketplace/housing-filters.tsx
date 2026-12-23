'use client'

import Link from 'next/link'
import { useState } from 'react'
import { AMENITIES } from '@/lib/listings/types'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

// HOUSING'S FILTER PANEL (design_handoff_marketplace_redesign §3.5): a glass panel with "Rent up to $X"
// (800 to 4,500 in steps of 50) and the amenity chips. Still a plain GET form, so the filtered page
// stays a shareable URL and the server narrows the read (listHousingListings). Every selected amenity
// must match. The slider only writes `max` once it has been moved, so an untouched panel filters nothing.

const MIN = 800
const MAX = 4500

export interface HousingFilterValues {
  type: string
  kind: string
  min: string
  max: string
  beds: string
  by: string
  pets: boolean
  furnished: boolean
  amenities: string[]
}

const BEDS = [
  { value: '', label: 'Any' },
  { value: '1', label: '1 or more' },
  { value: '2', label: '2 or more' },
  { value: '3', label: '3 or more' },
  { value: '4', label: '4 or more' },
]

export function HousingFilters({ values, kinds, active }: { values: HousingFilterValues; kinds: { key: string; label: string }[]; active: boolean }) {
  const { type, min, max, amenities } = values
  const [flags, setFlags] = useState({ pets: values.pets, furnished: values.furnished })
  const start = Number(max) || MAX
  const [rent, setRent] = useState(Math.min(Math.max(start, MIN), MAX))
  const [touched, setTouched] = useState(!!max)
  const [picked, setPicked] = useState<string[]>(amenities)
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : [...p, slug]))
  return (
    <form method="get" className="mk-glass mk-filters" aria-label="Filter housing">
      {type && <input type="hidden" name="type" value={type} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1 text-body-sm">
          <span>Looking for</span>
          <Select name="kind" defaultValue={values.kind} options={[{ value: '', label: 'Everything' }, ...kinds.map((k) => ({ value: k.key, label: k.label }))]} />
        </label>
        <label className="space-y-1 text-body-sm">
          <span>Bedrooms</span>
          <Select name="beds" defaultValue={values.beds} options={BEDS} />
        </label>
        <label className="space-y-1 text-body-sm">
          <span>Free by</span>
          <Input type="date" name="by" defaultValue={values.by} />
        </label>
        <label className="space-y-1 text-body-sm">
          <span>Rent from</span>
          <Input type="number" name="min" min={0} step={50} inputMode="numeric" defaultValue={min} placeholder="Any" />
        </label>
      </div>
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
        {([['pets', 'Pets welcome'], ['furnished', 'Furnished']] as const).map(([key, label]) => (
          <button key={key} type="button" className={flags[key] ? 'chip on' : 'chip'} aria-pressed={flags[key]} onClick={() => setFlags((f) => ({ ...f, [key]: !f[key] }))}>
            {label}
            {flags[key] && <input type="hidden" name={key} value="1" />}
          </button>
        ))}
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
