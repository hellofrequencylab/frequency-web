'use server'

import { createHash } from 'node:crypto'
import { headers } from 'next/headers'
import { normalizeHost, parseAppHosts, routeSiteHost } from '@/lib/sites/host'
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

// An empty snapshot can still have a newer consent decision. Pin it before reading the review.
async function consentEpoch(id: string): Promise<string | null | false> {
  let epoch: string | null = null
  return await hasConsent(id, 'ai_memory', value => { epoch = value }) ? epoch : false
}

// Never expose an account ID, other saved details or even the full revision to the editor.
function project(id: string, memory: MemoryReview | null, epoch: string | null) {
  const entries = memory?.entries.filter(entry => entry.field === 'constraints' && entry.origin?.source === 'editor'
    && layouts.some(layout => note(layout) === entry.value)) ?? []
  if (entries.length > 1) throw new Error('Multiple saved choices')
  const entry = entries[0]
  const layout = layouts.find(key => note(key) === entry?.value) ?? null
  const token = createHash('sha256').update(JSON.stringify([id, memory?.revision ?? null, epoch, layout])).digest('hex')
  return { choice: { layout, token }, entry }
}

// The website editor runs on its own domain. Resolve the acting editor on each
// request, never the Space owner or a member ID supplied with the layout.
async function authorizeLayoutActor(): Promise<string | null> {
  const host = normalizeHost((await headers()).get('host'))
  if (!host) return null
  const route = routeSiteHost(host, '/admin/editor', '', parseAppHosts(process.env.APP_HOSTS))
  if (route.kind === 'rewrite') {
    const { authorizeWebsiteEditor } = await import('@/lib/sites/editor/authorization')
    const editor = await authorizeWebsiteEditor(host)
    if (!editor?.profileId) return null
    return editor.profileId
  }
  if (route.kind !== 'none') return null
  const db = await createClient()
  const { data: { user }, error } = await db.auth.getUser()
  if (error || !user) return null
  const profile = await db.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (profile.error) throw new Error('Profile lookup failed')
  return profile.data?.id ?? null
}

export async function myLayoutPreference(change?: LayoutChoice): Promise<ActionResult<LayoutChoice>> {
  try {
    if (change !== undefined && (!change || typeof change.token !== 'string'
      || (change.layout !== null && !layouts.includes(change.layout)))) return fail(stale)
    if (await readImpersonation()) return fail('Return to your own account to use a saved layout.')
    const id = await authorizeLayoutActor()
    if (!id) return fail('Reopen your editor or sign in again to check your saved layout.')
    const epoch = await consentEpoch(id)
    if (epoch === false) return fail(off)
    const memory = await reviewMyMemory(id)
    if (await consentEpoch(id) !== epoch) return fail(stale)
    const { choice, entry } = project(id, memory, epoch)
    if (!change) return ok(choice)
    if (choice.token !== change.token) return fail(stale)
    if (choice.layout === change.layout) return ok(choice)
    const value = change.layout === null ? null : note(change.layout)
    if (memory && entry) {
      const key = { field: 'constraints' as const, index: entry.index, revision: memory.revision }
      const result = await reviseMyMemory(id, value === null
        ? { ...key, kind: 'forget' } : { ...key, kind: 'edit', value }, { editorEpoch: epoch })
      if (!result.ok) return fail(result.error)
    } else {
      if (!value || memory?.entries.some(e => e.field === 'constraints' && e.value.toLowerCase() === value.toLowerCase())) {
        return fail('Review this preference in Settings before saving a layout.')
      }
      const result = await rememberFacts(id, { constraints: [value] }, { editorRevision: memory?.revision ?? null, editorEpoch: epoch })
      if (!result.ok) return fail(result.error)
    }
    revalidatePath('/feed')
    revalidatePath('/settings')
    if (await consentEpoch(id) !== epoch) return fail(unknown)
    const saved = project(id, await reviewMyMemory(id), epoch).choice
    if (await consentEpoch(id) !== epoch || saved.layout !== change.layout) return fail(unknown)
    return ok(saved)
  } catch {
    return fail(unknown)
  }
}
