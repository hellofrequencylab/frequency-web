'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { z } from 'zod'
import { parseInput, uuid } from '@/lib/validation'
import { bareHost, cleanKeyword, locationFor, MAX_ACTIVE_KEYWORDS } from '@/lib/seo-tracker/core'
import { addCompetitor, addKeyword, deactivateKeyword, removeCompetitor } from '@/lib/seo-tracker/store'
import { briefError, log } from '@/lib/log'

// The Insights Search tab's edits (LIVE-4540): the keyword watch list and the competitor list. Insights staff with
// write access and janitors only; every value is parsed here, never trusted from the form. Each answers with a line to
// show when nothing, or not everything, was saved (LIVE-4668).

const AT_ONCE = 50

const keywordForm = z.object({
  // One per line or comma, so a short list can be pasted at once.
  keywords: z.string().max(3000, 'That is too much text. Add up to 50 keywords at a time.')
    .transform((s) => [...new Set(s.split(/[\n,]/).map(cleanKeyword).filter((k): k is string => !!k))])
    .refine((list) => list.length > 0, 'Enter at least one keyword of 2 to 120 characters.')
    .refine((list) => list.length <= AT_ONCE, `Add up to ${AT_ONCE} keywords at a time.`),
  intent: z.enum(['local', 'host', 'brand', 'other']).catch('local'),
})

const WEBSITE = 'Enter a website like example.com.'

const competitorForm = z.object({
  domain: z.string().max(200, WEBSITE).transform((s, ctx) => bareHost(s) ?? (ctx.addIssue({ code: 'custom', message: WEBSITE }), z.NEVER)),
  label: z.string().max(200, 'That name is too long. Use up to 80 characters.').transform((s) => s.replace(/\s+/g, ' ').trim().slice(0, 80)),
})

export interface SeoEdit { error?: string }

/** parseInput throws "field: what is wrong". The form shows the second half. */
const refused = (e: unknown): SeoEdit => ({ error: e instanceof Error ? e.message.replace(/^\w+: /, '') : 'Check what you entered and try again.' })

/** Run one write, refresh the tab either way (part of a list may have saved), and put a failure in words. */
async function edit(what: string, write: () => Promise<string | void>): Promise<SeoEdit> {
  let error: string | void
  try {
    error = await write()
  } catch (e) {
    log.error('insights.seo_edit_failed', { what, error: briefError(e) })
    error = `We could not ${what} just now. Check the list, then try again.`
  }
  revalidatePath('/admin/insights')
  return error ? { error } : {}
}

export async function addSeoKeywordAction(form: FormData): Promise<SeoEdit> {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  let input: z.infer<typeof keywordForm>
  try { input = parseInput(keywordForm, { keywords: String(form.get('keywords') ?? ''), intent: form.get('intent') }) } catch (e) { return refused(e) }
  const { keywords, intent } = input
  return edit('save every keyword', async () => {
    for (const [i, k] of keywords.entries()) {
      if (await addKeyword(k, intent, locationFor(intent), 'manual', MAX_ACTIVE_KEYWORDS)) continue
      const left = keywords.length - i
      return `The list is full at ${MAX_ACTIVE_KEYWORDS} keywords, so ${left} ${left === 1 ? 'was' : 'were'} not added. Stop watching some, then add the rest.`
    }
  })
}

export async function removeSeoKeywordAction(id: string): Promise<SeoEdit> {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  let row: string
  try { row = parseInput(uuid, id) } catch { return { error: 'That keyword was not found. Reload the page.' } }
  return edit('stop watching that keyword', () => deactivateKeyword(row))
}

export async function addSeoCompetitorAction(form: FormData): Promise<SeoEdit> {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  let input: z.infer<typeof competitorForm>
  try { input = parseInput(competitorForm, { domain: String(form.get('domain') ?? ''), label: String(form.get('label') ?? '') }) } catch (e) { return refused(e) }
  const { domain, label } = input
  return edit('save that competitor', () => addCompetitor(domain, label || domain))
}

export async function removeSeoCompetitorAction(id: string): Promise<SeoEdit> {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  let row: string
  try { row = parseInput(uuid, id) } catch { return { error: 'That competitor was not found. Reload the page.' } }
  return edit('remove that competitor', () => removeCompetitor(row))
}
