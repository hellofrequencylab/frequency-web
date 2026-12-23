'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getActiveTraining, completeTraining, setTrainingStep } from '@/lib/onboarding/training'

// Mark the caller's active training complete (ADR-157 §7). Resolves the active
// training server-side so the client can't complete one that isn't theirs.
export async function markTrainingComplete(expectedRole: string): Promise<{ ok: boolean }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false }
  const { data: p } = await supabase.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (!p) return { ok: false }

  const active = await getActiveTraining(p.id)
  if (!active || active.role !== expectedRole) return { ok: false }

  if (!(await completeTraining(p.id, active.role))) return { ok: false }
  revalidatePath('/academy')
  revalidatePath('/training')
  revalidatePath('/feed')
  return { ok: true }
}

// Mark one step of the caller's active training done or not done (LIVE-690). The active path is
// resolved server-side, and setTrainingStep only accepts a step that is on that path.
export async function markTrainingStep(stepId: string, done: boolean, expectedRole: string): Promise<{ ok: boolean }> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false }
  const { data: p } = await supabase.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (!p) return { ok: false }

  const active = await getActiveTraining(p.id)
  if (!active || active.role !== expectedRole || typeof stepId !== 'string') return { ok: false }

  const ok = await setTrainingStep(p.id, active.role, stepId, done === true)
  if (ok) {
    revalidatePath('/training')
    revalidatePath('/academy')
  }
  return { ok }
}
