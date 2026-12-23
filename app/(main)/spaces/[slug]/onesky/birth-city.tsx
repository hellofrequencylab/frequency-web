'use client'

import { BirthCitySearch } from '@/components/onesky/birth-city-search'
import type { CityProps } from '@/components/onesky/client-reports'

// The search goes through Frequency's server (components/onesky/birth-city-search.tsx). When it cannot
// answer, the form still works: the operator can try again or choose "Unknown · date only".
export function BirthCity({ value, change }: CityProps) {
  return <div>
    <p className="mb-1 text-body-sm font-semibold text-text">Birth city</p>
    {value ? <p>{value.label} <button type="button" className="text-primary underline" onClick={()=>change(null)}>Change city</button></p>
      : <BirthCitySearch onPick={p => change({ label:p.label, lat:p.lat, lng:p.lng })} />}
  </div>
}
