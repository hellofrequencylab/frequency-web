'use server'

import { z } from 'zod'
import { getMyProfileId } from '@/lib/auth'
import { readImpersonation } from '@/lib/impersonation'
import { rateLimitOk } from '@/lib/rate-limit'
import { runRecipe } from './recipes'
import { authorizeRoutineOwner, changeRoutine, loadRoutines, pauseRoutines } from './routines'
import { isRoutineId, type Routine } from './routines-catalog'

// Scheduling has its own endpoint. A one-time preview can never activate a clock.
const revision = z.string().min(1).max(64)
const command = z.discriminatedUnion('command', [
  z.strictObject({ command: z.literal('status') }),
  z.strictObject({ command: z.literal('enable'), id: z.string(), revision: revision.nullable(), zone: z.string().max(128) }),
  z.strictObject({ command: z.literal('pause'), id: z.string(), revision }),
  z.strictObject({ command: z.literal('stop') }),
])
export type ScheduleCommand = z.infer<typeof command>
export type ScheduleState = { zone: string; routines: Routine[] }
type Result = { ok: true; state: ScheduleState } | { ok: false; error: string }
const denied = { ok: false, error: 'Sign in as the Space owner and check your automation access.' } as const
const invalid = { ok: false, error: 'Choose an available schedule and try again.' } as const
const unavailable = { ok: false, error: 'Could not confirm your schedules. Check again before retrying.' } as const

// The expected owner only narrows access if an old tab survives an account switch.
// The authenticated profile and current Space determine all reads and writes.
export async function manageOwnerSchedule(spaceId: string, expectedOwner: string, input: unknown): Promise<Result> {
  const parsed = command.safeParse(input)
  if (!parsed.success || !z.guid().safeParse(spaceId).success) return invalid
  const action = parsed.data
  try {
    const actor = await getMyProfileId()
    if (!actor || actor !== expectedOwner || await readImpersonation() !== null) return denied
    const owner = await authorizeRoutineOwner(spaceId, actor)
    if (!owner) return denied
    if (action.command === 'stop') {
      if (!await pauseRoutines(owner)) return unavailable
    } else if (action.command !== 'status') {
      if (!isRoutineId(action.id)) return invalid
      if (action.command === 'enable') {
        if (action.zone !== owner.zone) return { ok: false, error: 'The time zone changed. Check schedules again.' }
        const allowed = await rateLimitOk('flowweb_preview', actor, 30, '1 m', { whenUnconfigured: 'allow' })
        if (!allowed) return { ok: false, error: 'Take a minute before scheduling another review.' }
        // Never rely on a client-supplied report or a previous preview as proof.
        const trial = await runRecipe(spaceId, action.id)
        if (!trial.ok) return trial
        if (await getMyProfileId() !== actor || await readImpersonation() !== null) return denied
      }
      const result = await changeRoutine(owner, action.id, action.revision, action.command === 'enable')
      if ('error' in result && result.error) return { ok: false, error: result.error }
    }
    const routines = await loadRoutines(owner)
    const current = await authorizeRoutineOwner(spaceId, await getMyProfileId())
    if (!current || current.actor !== actor || current.zone !== owner.zone || await readImpersonation() !== null) return denied
    // A lost update or an unavailable readback must not produce a success receipt.
    if (action.command === 'stop' && routines.some(r => r.enabled)) return unavailable
    if ('id' in action && routines.find(r => r.id === action.id)?.enabled !== (action.command === 'enable')) return unavailable
    return { ok: true, state: { routines, zone: owner.zone } }
  } catch {
    return unavailable
  }
}
