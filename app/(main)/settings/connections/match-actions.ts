'use server'

// Match-preference actions (Resonance Feed Phase 5, ADR-419). The member opts into
// romance matching + the astrology signal and enters birth data. Self-authorized:
// only ever writes the caller's own member_match_prefs row (profile_id = caller), so
// the admin-client upsert is scoped to the caller and can touch no one else.

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { type ActionResult, ok, fail } from '@/lib/action-result'
// The ONE allowed import site of the ephemeris seam (ADR-1138): charts are computed
// in-process HERE, at save time, and stored — matching only ever reads the stored chart.
import { computeBirthSky, computeNatalChart } from '@/lib/astrology/chart'
import { localBirthToUtc } from '@/lib/astrology/sky-data'
import { tzFromLatLng } from '@/lib/time/zone'
import { getMyMatchPrefs, type BirthData } from '@/lib/match/prefs'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'

// What a member may declare they're open to. 'community' (the platonic default) and
// 'romance'. Kept to a known set so the column can never carry junk.
const KNOWN_INTENTS = new Set(['community', 'romance'])

export interface SaveMatchPrefsInput {
  romanceMode?: boolean
  astrologyOptIn?: boolean
  /** Let the birth chart count in Housing roommate matches. Its own switch: it turns no other chart feature on. */
  housingChartOptIn?: boolean
  connectIntent?: string[]
  /** Birth date 'YYYY-MM-DD' (the sun-sign input); empty string clears it. */
  birthDate?: string
  /** Optional local birth time 'HH:MM', sent WITH birthDate; empty or absent means unknown. */
  birthTime?: string
  /** Optional birth city, sent WITH birthDate; null means unknown. */
  birthPlace?: { label: string; lat: number; lng: number } | null
}

/** Validate the optional time + place. Returns the clean pair or an error message. */
function cleanTimeAndPlace(
  time: string | undefined,
  place: SaveMatchPrefsInput['birthPlace'],
): { time: string | null; place: BirthData['place']; error?: string } {
  const t = (time ?? '').trim()
  if (t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return { time: null, place: null, error: 'Enter your birth time as HH:MM.' }
  if (!place) return { time: t || null, place: null }
  const okPlace =
    typeof place.label === 'string' && place.label.trim().length > 0 && place.label.length <= 200 &&
    Number.isFinite(place.lat) && Math.abs(place.lat) <= 90 &&
    Number.isFinite(place.lng) && Math.abs(place.lng) <= 180
  if (!okPlace) return { time: null, place: null, error: 'Pick your birth city from the list.' }
  return { time: t || null, place: { label: place.label.trim(), lat: place.lat, lng: place.lng } }
}

export async function saveMatchPrefsAction(input: SaveMatchPrefsInput): Promise<ActionResult> {
  const me = await getMyProfileId()
  if (!me) return fail('Sign in to change your settings.')

  const patch: Record<string, unknown> = { profile_id: me, updated_at: new Date().toISOString() }

  if (typeof input.romanceMode === 'boolean') patch.romance_mode = input.romanceMode
  if (typeof input.astrologyOptIn === 'boolean') patch.astrology_opt_in = input.astrologyOptIn
  if (typeof input.housingChartOptIn === 'boolean') patch.housing_chart_opt_in = input.housingChartOptIn

  if (input.connectIntent !== undefined) {
    const clean = input.connectIntent.filter((i) => KNOWN_INTENTS.has(i))
    patch.connect_intent = clean.length ? Array.from(new Set(clean)) : ['community']
  }

  if (input.birthDate !== undefined && typeof input.birthDate !== 'string') return fail('Enter a birth date.')
  if (input.astrologyOptIn === false || input.birthDate?.trim() === '') {
    if (chartResonanceMembersOn()) {
      patch.chart_resonance_opt_in = false
      patch.chart_public = false
    }
  }

  // The Housing switch means nothing without a birth date, so it never reads as on when it cannot count.
  if (input.housingChartOptIn === true && !input.birthDate?.trim()) {
    if (!(await getMyMatchPrefs(me)).birthData?.date) return fail('Add your birth date first.')
  }

  if (input.birthDate !== undefined) {
    const d = input.birthDate.trim()
    if (d === '') {
      patch.astrology_opt_in = false
      patch.housing_chart_opt_in = false
      patch.birth_data = null
      patch.natal_chart = null
      patch.birth_sky = null
    } else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return fail('Enter your birth date as YYYY-MM-DD.')
      const year = Number(d.slice(0, 4))
      if (year < 1900 || year > 2025) return fail('That birth year looks off.')
      const extra = cleanTimeAndPlace(input.birthTime, input.birthPlace)
      if (extra.error) return fail(extra.error)
      const tz = extra.place ? tzFromLatLng(extra.place.lat, extra.place.lng) : null
      // This legacy form collects no Team approval. Never convert a private chart back to legacy visibility.
      const birth: BirthData = { date: d, time: extra.time, place: extra.place, tz, teamSharing: 'private' }
      patch.birth_data = birth
      // Derived, stored, recomputable (ADR-1138). Deterministic per date, so re-saving is
      // idempotent; null (unparseable/ephemeris failure) falls back to the sun-sign signal.
      // Requires migration 20270326000000 (natal_chart column) to be applied first.
      patch.natal_chart = computeNatalChart(birth)
      // The full sky (ADR-2020, migration 20270349500000). A birth time only counts with a
      // place: without the zone we would guess the instant, and Human Design would invent a
      // chart. Time + place gives a timed sky; anything less, a date-only one.
      const instantMs = extra.time && tz ? localBirthToUtc(d, extra.time, tz) : null
      patch.birth_sky = computeBirthSky(
        instantMs !== null
          ? { instantMs, lat: extra.place?.lat, lng: extra.place?.lng }
          : { date: d },
      )
    }
  }

  // member_match_prefs is reached untyped until the types regenerate (ADR-246).
  // Self-scoped: profile_id is ALWAYS the caller.
  const admin = createAdminClient() as unknown as {
    from: (t: string) => {
      upsert: (rows: Record<string, unknown>, opts?: Record<string, unknown>) => Promise<{ error: unknown }>
    }
  }
  const { error } = await admin.from('member_match_prefs').upsert(patch, { onConflict: 'profile_id' })
  if (error) return fail('Could not save your match preferences.')

  revalidatePath('/settings/connections')
  revalidatePath('/settings') // the section now renders on the unified Settings page
  revalidatePath('/feed')
  revalidatePath('/housing/roommates')
  if (input.birthDate !== undefined || input.astrologyOptIn !== undefined) {
    revalidatePath('/profile/chart')
    revalidatePath('/apps/onesky')
    revalidatePath('/team')
    revalidatePath('/team/people/' + encodeURIComponent(me))
    revalidatePath('/admin/team/person/' + encodeURIComponent(me))
    revalidatePath('/admin/team')
  }
  return ok()
}
