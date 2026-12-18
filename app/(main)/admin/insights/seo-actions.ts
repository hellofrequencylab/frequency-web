'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/admin/guard'
import { parseInput, uuid, z } from '@/lib/validation'
import { bareHost, cleanKeyword, locationFor, MAX_ACTIVE_KEYWORDS } from '@/lib/seo-tracker/core'
import { addCompetitor, addKeyword, deactivateKeyword, removeCompetitor } from '@/lib/seo-tracker/store'

// The Insights Search tab's edits (LIVE-4540): the keyword watch list and the competitor list. Insights staff with
// write access and janitors only; every value is parsed here, never trusted from the form.

const keywordForm = z.object({
  // One per line or comma, so a short list can be pasted at once.
  keywords: z.string().max(3000).transform((s) => s.split(/[\n,]/).map(cleanKeyword).filter((k): k is string => !!k).slice(0, 50)),
  intent: z.enum(['local', 'host', 'brand', 'other']).catch('local'),
})

const competitorForm = z.object({
  domain: z.string().max(200).transform((s, ctx) => bareHost(s) ?? (ctx.addIssue({ code: 'custom', message: 'Enter a website like example.com' }), z.NEVER)),
  label: z.string().max(200).transform((s) => s.replace(/\s+/g, ' ').trim().slice(0, 80)),
})

export async function addSeoKeywordAction(form: FormData) {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  const { keywords, intent } = parseInput(keywordForm, { keywords: String(form.get('keywords') ?? ''), intent: form.get('intent') })
  for (const k of keywords) if (!(await addKeyword(k, intent, locationFor(intent), 'manual', MAX_ACTIVE_KEYWORDS))) break
  revalidatePath('/admin/insights')
}

export async function removeSeoKeywordAction(id: string) {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  await deactivateKeyword(parseInput(uuid, id))
  revalidatePath('/admin/insights')
}

export async function addSeoCompetitorAction(form: FormData) {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  const { domain, label } = parseInput(competitorForm, { domain: String(form.get('domain') ?? ''), label: String(form.get('label') ?? '') })
  await addCompetitor(domain, label || domain)
  revalidatePath('/admin/insights')
}

export async function removeSeoCompetitorAction(id: string) {
  await requireAdmin('janitor', { staff: 'insights', staffLevel: 'write' })
  await removeCompetitor(parseInput(uuid, id))
  revalidatePath('/admin/insights')
}
