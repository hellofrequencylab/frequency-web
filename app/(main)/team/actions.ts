'use server'

// /team actions (owner 2026-12-13, Player System phases 1 and 2): save your own Player Card, and your weekly
// PULSE check-in. The profile id always comes from the session, never from the form, and both writes need a
// live `team` tag. The store (lib/team/player.ts) is service role only, so these checks are the gate.

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireProfileId } from '@/lib/auth'
import { parseInput, z } from '@/lib/validation'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { CHECKIN_PROMPTS, WORK_STAGES, weekStartOf } from '@/lib/team/player-core'
import { isOnTeam, saveCard, saveCheckin } from '@/lib/team/player'

const PATH = '/team'
const line = z.string().trim().max(280)

async function teamCaller(): Promise<string> {
  const profileId = await requireProfileId()
  if (!(await isOnTeam(profileId))) redirect(PATH)
  return profileId
}

export async function savePlayerCardAction(formData: FormData): Promise<void> {
  const profileId = await teamCaller()
  const input = parseInput(
    z.object({
      give: line,
      avoid: line,
      feedback: line,
      decide: z.string().max(20),
      ask: z.string().max(20),
      hours: z.array(z.string().max(20)).max(4),
      capacityHours: z.string().max(4),
      motives: z.array(z.string().max(20)).max(6),
      growthEdge: line,
    }),
    {
      give: formData.get('give') ?? '',
      avoid: formData.get('avoid') ?? '',
      feedback: formData.get('feedback') ?? '',
      decide: formData.get('decide') ?? '',
      ask: formData.get('ask') ?? '',
      hours: formData.getAll('hours'),
      capacityHours: formData.get('capacityHours') ?? '',
      motives: formData.getAll('motives'),
      growthEdge: formData.get('growthEdge') ?? '',
    },
  )
  const stages = Object.fromEntries(WORK_STAGES.map((s) => [s.key, formData.get(`stage_${s.key}`)]))
  // sanitizeCard (inside saveCard) drops unknown keys, caps motives at two and rates stages 1 to 5.
  const res = await saveCard(profileId, { ...input, capacityHours: input.capacityHours === '' ? null : input.capacityHours, stages })
  revalidatePath(PATH)
  redirect(res.ok ? `${PATH}?saved=card` : `${PATH}?error=card`)
}

export async function saveCheckinAction(formData: FormData): Promise<void> {
  const profileId = await teamCaller()
  const input = parseInput(
    z.object({ energy: z.coerce.number().int().min(1).max(5), ...Object.fromEntries(CHECKIN_PROMPTS.map((p) => [p.key, line])) }),
    { energy: formData.get('energy'), ...Object.fromEntries(CHECKIN_PROMPTS.map((p) => [p.key, formData.get(p.key) ?? ''])) },
  ) as { energy: number } & Record<string, string>
  const { energy, ...answers } = input
  const week = weekStartOf(dayKeyIn(null, new Date()))
  const res = await saveCheckin(profileId, week, energy, answers)
  revalidatePath(PATH)
  redirect(res.ok ? `${PATH}?saved=checkin` : `${PATH}?error=checkin`)
}
