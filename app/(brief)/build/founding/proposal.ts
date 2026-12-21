import 'server-only'
import { z } from 'zod'
import { getPlatformSetting } from '@/lib/platform-flags'

const copy = z.array(z.string().min(1)).min(1)
const cards = z.array(z.object({ eyebrow: z.string(), title: z.string(), body: z.string() })).min(1)
const questions = z.array(z.object({
  title: z.string(), copy,
  links: z.array(z.object({
    label: z.string(),
    href: z.string().url().refine((s) => ['https://leginfo.legislature.ca.gov', 'https://www.law.cornell.edu'].includes(new URL(s).origin)),
  })),
}))
const amount = z.number().int().min(0).max(999_999_999)
const scenario = z.tuple([amount, amount, amount])
const proposal = z.object({
  intro: copy, vision: copy, invite: copy, business: copy, ownership: copy,
  roles: cards, steps: cards, faqs: questions, team: questions, launch: copy, timeline: cards, note: z.string(),
  model: z.object({
    unit: amount.positive(), months: z.number().int().min(1).max(36),
    plans: z.array(z.object({ name: z.string(), annual: amount.positive(), summary: z.string() })).length(2),
    split: z.array(z.number().int().min(0).max(100)).length(4).refine((a) => a.reduce((s, n) => s + n, 0) === 100),
    examples: z.tuple([scenario, scenario, scenario]),
  }),
})

export type Proposal = z.infer<typeof proposal>

// Request-scoped service read, called only after the library gate. Never ship a fallback draft.
export async function readProposal() {
  try {
    const result = proposal.safeParse(JSON.parse(await getPlatformSetting('build_founding_v1', 'null')))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
