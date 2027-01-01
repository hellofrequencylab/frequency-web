import 'server-only'
import { cache } from 'react'
import { z } from 'zod'
import { getPlatformSetting } from '@/lib/platform-flags'

// Only server-rendered, approved copies of the operating plan may leave the private store.
const line = z.string().trim().min(1).max(1200)
const note = z.tuple([line, line])
const week = z.tuple([line, line, line, line, line])
const junction = z.object({
  label: line, start: note, question: line, yes: note, no: note, finish: note,
})
const target = z.number().int().nonnegative()
const schema = z.object({
  intro: line, region: line, baseline: z.array(note).length(3),
  months: z.array(z.object({
    label: line, title: line, lead: line, gate: line, weeks: z.array(week).min(4).max(5),
  })).length(3).refine(ms => ms.flatMap(m => m.weeks).length === 13),
  paths: z.array(junction).length(2),
  metrics: z.array(z.tuple([line, line, target, target, target])).length(8),
  sections: z.array(z.object({ title: line, rows: z.array(note).min(1) })).min(3),
  close: line,
})

export type Plan = z.infer<typeof schema>

// Also checked on the shelf. Library access alone does not grant a personal operating plan.
export const ownsPlan = cache(async (profileId: string | null) =>
  !!profileId && profileId === await getPlatformSetting('build_creator_beta_owner_v1', ''))

export async function readPlan(profileId: string | null): Promise<Plan | null> {
  if (!await ownsPlan(profileId)) return null
  try {
    const value = JSON.parse(await getPlatformSetting('build_creator_beta_v1', 'null'))
    const parsed = schema.safeParse(value)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}
