'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { logAdminAction } from '@/lib/admin/audit'
import { saveGoalsSettings } from '@/lib/ops/goals'
import { GOALS_HREF, GOALS_SETTINGS_KEY, goalsPatchSchema } from '@/lib/ops/goals-core'
import { parseInput } from '@/lib/validation'

// One parse seam (lib/validation parseInput, HYG-101): a bad form comes back as a value, not a throw.
const attempt = <T>(run: () => T): { success: true; data: T } | { success: false; message: string } => {
  try {
    return { success: true, data: run() }
  } catch (e) {
    return { success: false, message: e instanceof Error ? e.message.replace(/^[\w.[\]]+: /, '') : '' }
  }
}


// The write half of /admin/goals (LIVE-3741): the year-one start date, the targets, and the three goals
// entered by hand. Site Admin and up, the same gate as the page; the action re-checks it, because the page
// hiding a form is not a gate. The input is parsed with zod before anything is read or written, and every
// save is written to the admin audit log with what changed.

export type SaveGoalsResult = { ok: true } | { ok: false; error: string }

export async function saveGoals(input: unknown): Promise<SaveGoalsResult> {
  const { profileId } = await requireAdmin('admin')
  const parsed = attempt(() => parseInput(goalsPatchSchema, input))
  if (!parsed.success) return { ok: false, error: parsed.message || 'That could not be saved. Check what you typed.' }
  const sections = Object.keys(parsed.data)
  if (sections.length === 0) return { ok: false, error: 'There was nothing to save.' }
  try {
    const { before, after } = await saveGoalsSettings(parsed.data, profileId)
    await logAdminAction({
      actorId: profileId,
      action: 'ops.goals.update',
      targetType: 'platform_setting',
      targetId: GOALS_SETTINGS_KEY,
      detail: { sections, before, after },
    })
  } catch {
    return { ok: false, error: 'That could not be saved just now. Nothing was changed. Try again in a minute.' }
  }
  revalidatePath(GOALS_HREF)
  return { ok: true }
}
