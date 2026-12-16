'use server'

// SAVE A BIRTH CHART ON A TEAM PROFILE (owner 2026-12-16: "We need a way to enter / edit a birth chart in a team
// profile"; LIVE-4095). A teammate saves their own from /team; an admin saves one for any teammate from
// /admin/team/person/<id>, including someone with no account yet. Birth details are private: they are read back
// only into this editor, for the person and admins, and only the reading shows anywhere else.

import { revalidatePath } from 'next/cache'
import { getMyProfileId } from '@/lib/auth'
import { requireAdmin } from '@/lib/admin/guard'
import { type ActionResult, ok, fail } from '@/lib/action-result'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { isTeamTarget, writeTeamBirth } from '@/lib/team/team'

export interface SaveTeamBirthInput {
  /** Whose chart: the caller's own profile id, or (admins only) a teammate's card id. */
  targetId: string
  astrologyOptIn: boolean
  /** 'YYYY-MM-DD'; empty clears the birth details. */
  birthDate: string
  /** Local 'HH:MM'; empty means unknown. */
  birthTime: string
  birthPlace: { label: string; lat: number; lng: number } | null
}

export async function saveTeamBirthAction(input: SaveTeamBirthInput): Promise<ActionResult> {
  const me = await getMyProfileId()
  if (!me) return fail('Sign in to save birth details.')
  const target = typeof input.targetId === 'string' ? input.targetId.trim() : ''
  if (!target) return fail('Pick a teammate.')
  // Your own chart is yours to keep. Anyone else's needs an admin, and they must be on the Team.
  if (target !== me) await requireAdmin('admin')
  if (!(await isTeamTarget(target))) return fail('That person is not on the Team.')

  const optIn = input.astrologyOptIn === true
  const date = (input.birthDate ?? '').trim()
  let record = null
  if (date) {
    const built = buildBirthRecord({ date, time: input.birthTime, place: input.birthPlace })
    if ('error' in built) return fail(built.error)
    record = built.record
  }
  if (!(await writeTeamBirth(target, optIn, record))) return fail('That did not save. Try again in a moment.')

  revalidatePath('/team')
  revalidatePath('/admin/team')
  revalidatePath(`/admin/team/person/${encodeURIComponent(target)}`)
  revalidatePath(`/team/people/${encodeURIComponent(target)}`)
  if (target === me) revalidatePath('/settings/connections')
  return ok()
}
