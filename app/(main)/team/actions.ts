'use server'

// /team action (owner 2026-12-13): save your own six team profile answers. The profile id always comes from the
// session, never from the form, and the write needs a live `team` tag. The store (lib/team/profile.ts) is
// service role only, so these checks are the gate.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireProfileId } from '@/lib/auth'
import { z } from 'zod'
import { parseInput } from '@/lib/validation'
import { isOnTeam, saveProfileAnswers } from '@/lib/team/profile'

const PATH = '/team'
const key = z.string().max(20)

export async function saveTeamProfileAction(formData: FormData): Promise<void> {
  const profileId = await requireProfileId()
  if (!(await isOnTeam(profileId))) redirect(PATH)
  const input = parseInput(
    z.object({
      lights: z.array(key).max(5),
      drains: key,
      ask: key,
      hours: z.array(key).max(4),
      weeklyHours: z.string().max(4),
      motives: z.array(key).max(6),
      never: z.string().trim().max(200),
    }),
    {
      lights: formData.getAll('lights'),
      drains: formData.get('drains') ?? '',
      ask: formData.get('ask') ?? '',
      hours: formData.getAll('hours'),
      weeklyHours: formData.get('weeklyHours') ?? '',
      motives: formData.getAll('motives'),
      never: formData.get('never') ?? '',
    },
  )
  // sanitizeAnswers (inside saveProfileAnswers) drops unknown keys, caps motives at two and keeps a drained
  // stage out of the lit ones.
  const res = await saveProfileAnswers(profileId, input)
  revalidatePath(PATH)
  revalidatePath('/admin/team')
  redirect(res.ok ? `${PATH}?saved=1` : `${PATH}?error=1`)
}
