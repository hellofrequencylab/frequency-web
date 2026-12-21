'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { reviewMyMemory, reviseMyMemory, type MemoryChange, type MemoryReview } from '@/lib/ai/memory'
import { type ActionResult, fail, ok } from '@/lib/action-result'

export async function manageMyMemory(change?: MemoryChange): Promise<ActionResult<MemoryReview | null>> {
  try {
    const db = await createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) return fail('Sign in again to review your saved details.')
    const { data: profile } = await db.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
    if (!profile) return fail('Could not find your profile.')
    if (change) {
      const result = await reviseMyMemory(profile.id, change)
      if (!result.ok) return fail(result.error)
      revalidatePath('/feed')
      revalidatePath('/settings')
    }
    return ok(await reviewMyMemory(profile.id))
  } catch {
    return fail('Could not verify your saved details. Please refresh and check again.')
  }
}
