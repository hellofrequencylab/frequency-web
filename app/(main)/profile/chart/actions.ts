'use server'

// YOUR CHART: SAVE AND REMOVE (Birth Chart Resonance M1, owner 2026-12-17; LIVE-4403). Self only: every write is
// the caller's own member_match_prefs row, through the session client, so the table's owner-only policies hold.
// Behind CHART_RESONANCE_MEMBERS_ENABLED: while it is off both actions refuse.

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { isOnTeam } from '@/lib/team/profile'
import { createClient } from '@/lib/supabase/server'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'

export interface SaveMyChartInput {
  /** 'YYYY-MM-DD'. */
  birthDate: string
  /** Local 'HH:MM'; empty means unknown. */
  birthTime: string
  /** 'exact', or 'about' (within an hour and a half). Ignored without a time. */
  timeConfidence: 'exact' | 'about'
  birthPlace: { label: string; lat: number; lng: number } | null
  /** Use my chart at all (astrology_opt_in). The two below need it. */
  useChart: boolean
  /** Birth Chart Resonance: my chart counts in member matching. */
  resonance: boolean
  /** The profile chip: Sun, Moon, Rising and Human Design type only. */
  chartPublic: boolean
  /** Only live Frequency Team members can choose the Team-specific reading. */
  teamSharing?: boolean
}

function done(me: string) {
  revalidatePath('/team')
  revalidatePath('/admin/team')
  revalidatePath('/team/people/' + encodeURIComponent(me))
  revalidatePath('/admin/team/person/' + encodeURIComponent(me))
  revalidatePath('/profile/chart')
  revalidatePath('/apps/onesky')
  revalidatePath('/settings/connections')
  revalidatePath('/settings')
}

export async function saveMyChartAction(input: SaveMyChartInput): Promise<ActionResult> {
  if (!chartResonanceMembersOn()) return fail('Your chart is not open yet.')
  const me = await getMyProfileId()
  if (!me) return fail('Sign in to save your chart.')
  const date = typeof input?.birthDate === 'string' ? input.birthDate.trim() : ''
  if (!date) return fail('Add your birth date first.')
  const built = buildBirthRecord({
    date,
    time: input.birthTime,
    place: input.birthPlace,
    timeConfidence: input.timeConfidence === 'about' ? 'about' : 'exact',
  })
  if ('error' in built) return fail(built.error)

  const useChart = input.useChart === true
  const share = useChart && input.teamSharing === true
  if (share && !(await isOnTeam(me))) return fail('Only a current teammate can share with the Team.')
  built.record.birth_data.teamSharing = share ? 'shared' : 'private'
  const supabase = await createClient()
  const { error } = await supabase.from('member_match_prefs').upsert(
    {
      profile_id: me,
      birth_data: built.record.birth_data as never,
      natal_chart: built.record.natal_chart as never,
      birth_sky: built.record.birth_sky as never,
      astrology_opt_in: useChart,
      // Matching and the chip both ride on "use my chart": off turns them off too.
      chart_resonance_opt_in: useChart && input.resonance === true,
      chart_public: useChart && input.chartPublic === true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'profile_id' },
  )
  if (error) return fail('That did not save. Try again in a moment.')
  done(me)
  return ok()
}

/** "Remove my birth details": the details, both stored charts and every chart switch, in one write. */
export async function removeMyBirthDetailsAction(): Promise<ActionResult> {
  if (!chartResonanceMembersOn()) return fail('Your chart is not open yet.')
  const me = await getMyProfileId()
  if (!me) return fail('Sign in first.')
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('member_match_prefs')
    .update({
      birth_data: null,
      natal_chart: null,
      birth_sky: null,
      astrology_opt_in: false,
      chart_resonance_opt_in: false,
      housing_chart_opt_in: false,
      chart_public: false,
      updated_at: new Date().toISOString(),
    })
    .eq('profile_id', me)
    .select('profile_id')
    .maybeSingle()
  if (error || data?.profile_id !== me) return fail('That did not go through. Try again in a moment.')
  done(me)
  return ok()
}
