'use server'

import { z } from 'zod'
import { getMyProfileId } from '@/lib/auth'
import { readImpersonation } from '@/lib/impersonation'
import { rateLimitOk } from '@/lib/rate-limit'
import { getSpaceById } from '@/lib/spaces/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceAutomationAllowed } from '@/lib/spaces/automation-access'
import { RECIPES } from './recipes-catalog'
import { runRecipe } from './recipes'

// The server only accepts a one-time review. Neither the actor, source
// evidence nor a destination comes from the browser.
const command = z.strictObject({
  command: z.literal('preview'),
  id: z.enum(RECIPES.map(item => item.id)),
})
export type FlowPreview = { id: string; title: string; lines: string[] }
type Result = { ok: true; preview: FlowPreview } | { ok: false; error: string }
const denied = { ok: false, error: 'Sign in as the Space owner and check your automation access.' } as const
const invalid = { ok: false, error: 'Choose an available flow and try again.' } as const

async function authorizeRoutineOwner(spaceId: string) {
  const actor = await getMyProfileId()
  // Act as member swaps the caller's session, so matching the owner ID alone is insufficient.
  if (!actor || await readImpersonation() !== null) return null
  const space = await getSpaceById(spaceId)
  if (!space || space.id !== spaceId || space.ownerProfileId !== actor || space.status !== 'active') return null
  const caps = await getSpaceCapabilities(space, actor)
  if (!caps.canEditProfile || !(await spaceAutomationAllowed(space))) return null
  return actor
}

export async function manageOwnerFlow(spaceId: string, input: unknown): Promise<Result> {
  const request = command.safeParse(input)
  if (!request.success || !z.guid().safeParse(spaceId).success) return invalid
  try {
    const actor = await authorizeRoutineOwner(spaceId)
    if (!actor) return denied
    const allowed = await rateLimitOk('flowweb_preview', actor, 30, '1 m', { whenUnconfigured: 'allow' })
    if (!allowed) return { ok: false, error: 'Take a minute before previewing another flow.' }
    const result = await runRecipe(spaceId, request.data.id)
    // Permissions can change while aggregating the report. Do not expose a
    // previous owner's results, even to the next authorized owner.
    if (await authorizeRoutineOwner(spaceId) !== actor) return denied
    if (!result.ok) return result
    return { ok: true, preview: { id: request.data.id, title: result.title, lines: result.lines } }
  } catch {
    return { ok: false, error: 'Could not load the review. Refresh and try again.' }
  }
}
