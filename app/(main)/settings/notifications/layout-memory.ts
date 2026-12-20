'use server'

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { readImpersonation } from '@/lib/impersonation'
import { hasConsent } from '@/lib/consent/consent'
import { rememberFacts, reviewMyMemory, reviseMyMemory, type MemoryReview } from '@/lib/ai/memory'
import { type ActionResult, fail, ok } from '@/lib/action-result'
import { AUTHOR_LAYOUTS } from '@/lib/sites/editor/vera-authoring'

type Layout = keyof typeof AUTHOR_LAYOUTS
export type LayoutChoice = { layout: Layout | null; token: string }
const layouts = Object.keys(AUTHOR_LAYOUTS) as Layout[]
const note = (layout: Layout) => 'My preferred page layout is ' + AUTHOR_LAYOUTS[layout] + '.'
const off = 'Vera’s memory is off or unavailable. You can still preview any layout.'
const stale = 'Your saved details changed. Check your saved layout again.'
const unknown = 'Could not verify your preference. Check your saved layout again.'

// Never expose an account ID, other saved details or even the full revision to the editor.
function project(id: string, memory: MemoryReview | null) {
  const entries = memory?.entries.filter(entry => entry.field === 'constraints' && entry.origin?.source === 'editor'
    && layouts.some(layout => note(layout) === entry.value)) ?? []
  if (entries.length > 1) throw new Error('Multiple saved choices')
  const entry = entries[0]
  const layout = layouts.find(key => note(key) === entry?.value) ?? null
  const token = createHash('sha256').update(JSON.stringify([id, memory?.revision ?? null, layout])).digest('hex')
  return { choice: { layout, token }, entry }
}

export async function myLayoutPreference(change?: LayoutChoice): Promise<ActionResult<LayoutChoice>> {
  try {
    if (change !== undefined && (!change || typeof change.token !== 'string'
      || (change.layout !== null && !layouts.includes(change.layout)))) return fail(stale)
    if (await readImpersonation()) return fail('Return to your own account to use a saved layout.')
    const db = await createClient()
    const { data: { user }, error } = await db.auth.getUser()
    if (error || !user) return fail('Sign in to check your saved layout.')
    const profile = await db.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
    const id = profile.data?.id
    if (profile.error || !id) return fail(unknown)
    if (!await hasConsent(id, 'ai_memory')) return fail(off)
    const memory = await reviewMyMemory(id)
    if (!await hasConsent(id, 'ai_memory')) return fail(off)
    const { choice, entry } = project(id, memory)
    if (!change) return ok(choice)
    if (choice.token !== change.token) return fail(stale)
    if (choice.layout === change.layout) return ok(choice)
    const value = change.layout === null ? null : note(change.layout)
    if (memory && entry) {
      const key = { field: 'constraints' as const, index: entry.index, revision: memory.revision }
      const result = await reviseMyMemory(id, value === null
        ? { ...key, kind: 'forget' } : { ...key, kind: 'edit', value }, 'editor')
      if (!result.ok) return fail(result.error)
    } else {
      if (!value || memory?.entries.some(e => e.field === 'constraints' && e.value.toLowerCase() === value.toLowerCase())) {
        return fail('Review this preference in Settings before saving a layout.')
      }
      const result = await rememberFacts(id, { constraints: [value] }, { editorRevision: memory?.revision ?? null })
      if (!result.ok) return fail(result.error)
    }
    revalidatePath('/feed')
    revalidatePath('/settings/notifications')
    if (!await hasConsent(id, 'ai_memory')) return fail(unknown)
    const saved = project(id, await reviewMyMemory(id)).choice
    if (!await hasConsent(id, 'ai_memory') || saved.layout !== change.layout) return fail(unknown)
    return ok(saved)
  } catch {
    return fail(unknown)
  }
}
