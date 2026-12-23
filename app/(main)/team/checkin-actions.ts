'use server'

// /team weekly check-in (Birth Chart Resonance T2, LIVE-4402): save your own check-in for this week. The profile
// id always comes from the session, never from the form, and the write needs a live `team` tag. The store
// (lib/team/checkins.ts) is service role only, so these checks are the gate.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireProfileId } from '@/lib/auth'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'
import { isOnTeam } from '@/lib/team/profile'
import { saveMyCheckIn } from '@/lib/team/checkins'

const PATH = '/team'

export async function saveTeamCheckInAction(formData: FormData): Promise<void> {
  const profileId = await requireProfileId()
  if (!(await isOnTeam(profileId))) redirect(PATH)
  const input = parseInput(
    z.object({ energy: z.string().max(1), heavy: z.string().max(600), need: z.string().max(600) }),
    { energy: formData.get('energy') ?? '', heavy: formData.get('heavy') ?? '', need: formData.get('need') ?? '' },
  )
  const res = await saveMyCheckIn(profileId, input)
  revalidatePath(PATH)
  revalidatePath('/admin/team')
  redirect(res.ok ? `${PATH}?checkin=saved#check-in` : `${PATH}?checkin=error#check-in`)
}
