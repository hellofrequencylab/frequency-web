'use server'

import { getCallerProfile } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { BIRTH_CITY_LIMIT, birthCityQuery, lookUpBirthCity, type BirthCityResult } from '@/lib/onesky/birth-city-search'

// The birth city search for OneSky, the member's own chart and a client report. The browser calls this
// action and nothing else, so the typed city reaches Frequency only, in a request body, never in an address.
// authz-ok: a signed-in member only (getCallerProfile on the first line after the feature switch). It reads no
// profile, opens no database client and returns public place names. The per-member limit keeps it from
// being used as an open lookup. No line here logs, and a failure carries no detail.
export async function searchBirthCityAction(text: string): Promise<BirthCityResult> {
  if (!chartResonanceMembersOn()) return { status: 'denied' }
  const caller = await getCallerProfile()
  if (!caller) return { status: 'denied' }
  const q = birthCityQuery(text)
  if (!q) return { status: 'invalid' }
  // Counted by member, and the counter's key never holds the text. An absent limiter denies in production.
  if (!(await rateLimitOk('onesky-birth-city', caller.id, BIRTH_CITY_LIMIT, '60 s'))) return { status: 'limited' }
  return lookUpBirthCity(q)
}
