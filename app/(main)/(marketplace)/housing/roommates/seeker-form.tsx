'use client'

import { HOUSING_LIMITS } from '@/lib/listings/housing-limits'
import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { LocationAutocomplete } from '@/components/admin/location-autocomplete'
import { useKeptForm } from '@/components/marketplace/use-kept-form'
import { HousingSubmit } from '../new/submit'
import { saveSeekerProfileAction } from '@/app/(main)/marketplace/actions'

// The seeker half (client) — captures budget, move-in, the search LOCATION (city
// typeahead → lat/lng) plus a radius, AND the lifestyle preferences the resonance
// match blends. Coordinates are stored but never rendered back to anyone.
//
// Fair-Housing note: gender_pref is offered ONLY when the member is looking to SHARE a
// living space (the roommate exemption to the Fair Housing Act covers sex/gender for a
// shared home). Age is captured as a SOFT hint for ranking, never advertised as a hard
// "must be X" requirement. See the honest note rendered below the fields.

const LABEL = 'mb-1 block text-body-sm font-medium text-text'

export interface LifestylePrefs {
  cleanliness: string
  socialLevel: string
  schedule: string
  diet: string
  pets: string
  smoking: string
  cannabis: string
  arrangement: string
  genderPref: string
  ageMin: string
  ageMax: string
}

export interface SeekerFormValues {
  active: boolean
  budgetMin: string
  budgetMax: string
  moveIn: string
  city: string
  lat: number | null
  lng: number | null
  radiusMiles: number
  /** Prefill for the lifestyle block — the roommates page maps the stored
   *  preferences jsonb through seekerPreferencesToLifestyle so a re-save keeps
   *  what the member already told us. Optional; missing keys fall back to the
   *  empty defaults for a first-time seeker. */
  lifestyle?: Partial<LifestylePrefs>
}

const EMPTY_LIFESTYLE: LifestylePrefs = {
  cleanliness: '',
  socialLevel: '',
  schedule: '',
  diet: '',
  pets: '',
  smoking: '',
  cannabis: '',
  arrangement: '',
  genderPref: '',
  ageMin: '',
  ageMax: '',
}

const SOCIAL_LEVELS = [
  { value: '', label: 'No preference' },
  { value: 'homebody', label: 'Homebody' },
  { value: 'balanced', label: 'A bit of both' },
  { value: 'social', label: 'Social, host often' },
]
const SCHEDULES = [
  { value: '', label: 'No preference' },
  { value: 'early_bird', label: 'Early bird' },
  { value: 'night_owl', label: 'Night owl' },
  { value: 'flexible', label: 'Flexible' },
]
const DIETS = [
  { value: '', label: 'No preference' },
  { value: 'omnivore', label: 'Omnivore' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
]
const PETS = [
  { value: '', label: 'No preference' },
  { value: 'have_pets', label: 'I have pets' },
  { value: 'ok_with_pets', label: 'Fine with pets' },
  { value: 'no_pets', label: 'Prefer no pets' },
]
const HOUSE_RULE = [
  { value: '', label: 'No preference' },
  { value: 'yes', label: 'Fine with it' },
  { value: 'outside_only', label: 'Outside only' },
  { value: 'no', label: 'Prefer none' },
]
const GENDER_PREF = [
  { value: '', label: 'No preference' },
  { value: 'women', label: 'Women' },
  { value: 'men', label: 'Men' },
  { value: 'nonbinary', label: 'Nonbinary' },
  { value: 'same_as_me', label: 'Same as me' },
]

/** One labelled lifestyle picker. Renamed off `Select` when this file adopted the primitive of
 *  that name; it is the labelled BLOCK, not the control. */
function LifestyleSelect({
  id,
  label,
  options,
  defaultValue,
}: {
  id: string
  label: string
  options: { value: string; label: string }[]
  defaultValue: string
}) {
  return (
    <div>
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      <Select id={id} name={id} defaultValue={defaultValue} options={options} />
    </div>
  )
}

export function SeekerForm({ initial }: { initial: SeekerFormValues }) {
  const ls: LifestylePrefs = { ...EMPTY_LIFESTYLE, ...(initial.lifestyle ?? {}) }
  const [state, form] = useKeptForm(saveSeekerProfileAction)
  const [city, setCity] = useState(initial.city)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    initial.lat != null && initial.lng != null ? { lat: initial.lat, lng: initial.lng } : null,
  )
  const [radius, setRadius] = useState(initial.radiusMiles)
  // Gender preference is only lawful (and only shown) when the member is sharing a living
  // space. Track the arrangement so the field appears / disappears with it.
  const [arrangement, setArrangement] = useState(ls.arrangement || 'shared')
  const isSharedLiving = arrangement === 'shared'

  return (
    <form
      {...form}
      className="mb-8 space-y-5 rounded-card border border-border bg-surface p-5 lift-1"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="budget_min" className={LABEL}>
            Budget min (per month)
          </label>
          <Input id="budget_min" name="budget_min" type="number" min="0" max={HOUSING_LIMITS.rent.max} defaultValue={initial.budgetMin} placeholder="e.g. 600" />
        </div>
        <div>
          <label htmlFor="budget_max" className={LABEL}>
            Budget max (per month)
          </label>
          <Input id="budget_max" name="budget_max" type="number" min="0" max={HOUSING_LIMITS.rent.max} defaultValue={initial.budgetMax} placeholder="e.g. 1200" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <span className={LABEL}>Where do you want to live?</span>
          <LocationAutocomplete
            value={initial.city || null}
            placeholder="Search a city or town"
            onPick={(p) => {
              setCity(p.label)
              setCoords({ lat: p.lat, lng: p.lng })
            }}
          />
          {/* The picked place + its coordinates ride along as hidden fields. */}
          <input type="hidden" name="city" value={city} />
          <input type="hidden" name="search_lat" value={coords?.lat ?? ''} />
          <input type="hidden" name="search_lng" value={coords?.lng ?? ''} />
        </div>
        <div>
          <label htmlFor="move_in" className={LABEL}>
            Move-in from
          </label>
          <Input id="move_in" name="move_in" type="date" defaultValue={initial.moveIn} />
        </div>
      </div>

      <div>
        <label htmlFor="radius_miles" className={LABEL}>
          How far out? <span className="font-normal text-subtle">{radius} mi</span>
        </label>
        <input
          id="radius_miles"
          name="radius_miles"
          type="range"
          min="1"
          max="100"
          step="1"
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          className="w-full accent-primary"
        />
      </div>

      {/* ── Lifestyle: what the match blends on, beyond resonance + budget + geo ── */}
      <div className="space-y-4 border-t border-border pt-5">
        <div>
          <label htmlFor="arrangement" className={LABEL}>
            What are you after?
          </label>
          <Select
            id="arrangement"
            name="arrangement"
            value={arrangement}
            onChange={(e) => setArrangement(e.target.value)}
            options={[
              { value: 'shared', label: 'A room in a shared home (roommates)' },
              { value: 'private', label: 'A whole place to myself' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cleanliness" className={LABEL}>
              Tidiness <span className="font-normal text-subtle">{ls.cleanliness || '3'} / 5</span>
            </label>
            <input
              id="cleanliness"
              name="cleanliness"
              type="range"
              min="1"
              max="5"
              step="1"
              defaultValue={ls.cleanliness || '3'}
              className="w-full accent-primary"
            />
          </div>
          <LifestyleSelect id="social_level" label="Social energy at home" options={SOCIAL_LEVELS} defaultValue={ls.socialLevel} />
          <LifestyleSelect id="schedule" label="Daily rhythm" options={SCHEDULES} defaultValue={ls.schedule} />
          <LifestyleSelect id="diet" label="Diet" options={DIETS} defaultValue={ls.diet} />
          <LifestyleSelect id="pets" label="Pets" options={PETS} defaultValue={ls.pets} />
          <LifestyleSelect id="smoking" label="Smoking" options={HOUSE_RULE} defaultValue={ls.smoking} />
          <LifestyleSelect id="cannabis" label="Cannabis" options={HOUSE_RULE} defaultValue={ls.cannabis} />
        </div>

        {isSharedLiving && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <LifestyleSelect id="gender_pref" label="Roommate gender" options={GENDER_PREF} defaultValue={ls.genderPref} />
            <div>
              <label htmlFor="age_min" className={LABEL}>
                Ideal age from
              </label>
              <Input id="age_min" name="age_min" type="number" min="18" max="120" defaultValue={ls.ageMin} placeholder="Any" />
            </div>
            <div>
              <label htmlFor="age_max" className={LABEL}>
                Ideal age to
              </label>
              <Input id="age_max" name="age_max" type="number" min="18" max="120" defaultValue={ls.ageMax} placeholder="Any" />
            </div>
          </div>
        )}

        <p className="rounded-control bg-surface-elevated p-3 text-meta text-subtle">
          Straight talk on roommate matching: tidiness, rhythm, and house rules help us rank who
          you would actually get along with, and they stay private to you. Gender preference is only
          offered when you are sharing a living space, and age is a soft hint for ranking, never a
          hard requirement we advertise. We never filter anyone out on protected traits.
        </p>
      </div>

      <Checkbox name="active" defaultChecked={initial.active} label="Show me as actively looking" wrapperClassName="flex" />

      {state?.error && <p role="alert" className="text-body-sm text-danger">{state.error}</p>}
      {state?.saved && <p role="status" className="text-body-sm text-success">{state.saved}</p>}

      <div className="flex justify-end">
        <HousingSubmit>Save and refresh matches</HousingSubmit>
      </div>
    </form>
  )
}
