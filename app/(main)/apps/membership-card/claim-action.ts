'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { sanitizeProfileHandle } from '@/lib/profile-input'

// Only fill a blank handle. An account switch or a second tab must never turn a claim into a rename.
export async function claimCardHandle(profileId: string, _previous: string, form: FormData): Promise<string> {
  const raw = form.get('handle')
  const invalid = 'Use 3 to 30 letters, numbers or underscores.'
  if (typeof raw !== 'string') return invalid
  let handle: string
  try {
    handle = sanitizeProfileHandle(raw)
  } catch {
    return invalid
  }
  const changed = 'Your account or handle changed. Reload this page to check your card.'
  const retry = 'We could not confirm your handle. Refresh the page before trying again.'
  try {
    const db = await createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) return 'Sign in again to choose your handle.'
    const { data: me, error } = await db.from('profiles').select('id, handle')
      .eq('auth_user_id', user.id).maybeSingle()
    if (error) return retry
    if (!me || me.id !== profileId || me.handle?.trim()) return changed
    const update = db.from('profiles').update({ handle }).eq('auth_user_id', user.id).eq('id', me.id)
    const expected = me.handle === null ? update.is('handle', null) : update.eq('handle', me.handle)
    const saved = await expected.select('handle').maybeSingle()
    if (saved.error?.code === '23505') return 'That handle is taken. Try another one.'
    if (saved.error) return retry
    if (saved.data?.handle !== handle) return changed
  } catch {
    return retry
  }
  revalidatePath('/apps/membership-card')
  revalidatePath('/codes')
  revalidatePath('/settings/profile')
  return ''
}
