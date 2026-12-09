'use server'

// Program Library actions. Every mutation re-checks the caller server-side (a Server Action is a public
// POST endpoint): host and up on the community ladder, or the 'community' staff desk, the same gate as
// Circle Templates. Writes go through lib/programs/library-data.ts on the service-role client.

import { revalidatePath } from 'next/cache'
import { getCallerProfile } from '@/lib/auth'
import { authorizeAction } from '@/lib/admin/guard'
import { ok, fail, type ActionResult } from '@/lib/action-result'
import { logAdminAction } from '@/lib/admin/audit'
import { KIT_SLOT_KEYS } from '@/lib/programs/kit'
import { saveKitSlot, startProgramPlan } from '@/lib/programs/library-data'
import { parseInput, uuid, z } from '@/lib/validation'

async function requireOperator() {
  return authorizeAction(await getCallerProfile(), 'host', 'community')
}

function str(fd: FormData, key: string): string {
  const v = fd.get(key)
  return typeof v === 'string' ? v.trim() : ''
}

const optionalUrl = (re: RegExp, message: string) =>
  z
    .string()
    .max(2000)
    .transform((v) => v || null)
    .refine((v) => v === null || re.test(v), message)

const kitSlotInput = z.object({
  channelId: uuid,
  programSlug: z.string().max(120),
  slot: z.string().refine((v) => KIT_SLOT_KEYS.has(v), 'That kit slot could not be found.'),
  body: z.string().max(20000),
  imageUrl: optionalUrl(/^https?:\/\//i, 'An image link starts with https://'),
  linkUrl: optionalUrl(/^(https?:\/\/|\/)/i, 'A link starts with https:// or /'),
  status: z.string().transform((v): 'draft' | 'ready' => (v === 'ready' ? 'ready' : 'draft')),
})

const programInput = z.object({ channelId: uuid, programSlug: z.string().max(120) })

export async function saveKitSlotAction(fd: FormData): Promise<ActionResult> {
  let caller
  try {
    caller = await requireOperator()
  } catch {
    return fail('Only community staff can edit a Program kit.')
  }
  let input
  try {
    input = parseInput(kitSlotInput, {
      channelId: str(fd, 'channelId'),
      programSlug: str(fd, 'programSlug'),
      slot: str(fd, 'slot'),
      body: str(fd, 'body'),
      imageUrl: str(fd, 'imageUrl'),
      linkUrl: str(fd, 'linkUrl'),
      status: str(fd, 'status'),
    })
  } catch (e) {
    return fail(e instanceof Error ? e.message.replace(/^[a-zA-Z]+: /, '') : 'That slot could not be saved.')
  }
  const { channelId, programSlug, slot } = input

  try {
    await saveKitSlot(channelId, slot, { body: input.body, imageUrl: input.imageUrl, linkUrl: input.linkUrl, status: input.status }, caller.id)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not save that slot.')
  }
  await logAdminAction({ actorId: caller.id, action: 'program_kit.save', targetType: 'topical_channel', targetId: channelId, detail: { slot } })
  revalidatePath('/admin/program-library')
  if (programSlug) revalidatePath(`/admin/program-library/${programSlug}`)
  return ok()
}

export async function startProgramPlanAction(fd: FormData): Promise<ActionResult<{ planId: string; spaceSlug: string }>> {
  let caller
  try {
    caller = await requireOperator()
  } catch {
    return fail('Only community staff can start a Program to-do list.')
  }
  let channelId: string
  let programSlug: string
  try {
    ;({ channelId, programSlug } = parseInput(programInput, { channelId: str(fd, 'channelId'), programSlug: str(fd, 'programSlug') }))
  } catch {
    return fail('That Program could not be found.')
  }
  try {
    const res = await startProgramPlan(channelId, caller.id)
    await logAdminAction({ actorId: caller.id, action: 'program_plan.start', targetType: 'topical_channel', targetId: channelId, detail: { planId: res.planId } })
    revalidatePath('/admin/program-library')
    if (programSlug) revalidatePath(`/admin/program-library/${programSlug}`)
    return ok(res)
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Could not start the to-do list.')
  }
}
