import 'server-only'
import { z } from 'zod'
import { getPlatformSetting } from '@/lib/platform-flags'

// The words live in platform_settings, not in this public repository: the proposal is unreleased.
// v2 (2026-12-22) is the one Fifth Seat page that replaced the Founding plan and the four Ownership chapters.
const copy = z.array(z.string().min(1)).min(1)
const card = z.object({ eyebrow: z.string(), title: z.string(), body: z.string() })
const cards = z.array(card).min(1)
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
  intro: copy,
  basics: cards.length(3),
  invite: copy, steps: cards,
  // Five board seats. The last one is the fifth seat, the one seatholders choose.
  board: z.object({ copy, seats: z.array(card).length(5), guard: copy }),
  money: copy, moneyNote: z.string(),
  launch: copy, timeline: cards, note: z.string(),
  faqs: questions, team: questions,
  model: z.object({
    unit: amount.positive(), months: z.number().int().min(1).max(36),
    split: z.array(z.number().int().min(0).max(100)).length(4).refine((a) => a.reduce((s, n) => s + n, 0) === 100),
    examples: z.tuple([scenario, scenario, scenario]),
  }),
})

export type Proposal = z.infer<typeof proposal>

// Request-scoped service read, called only after the library gate. Never ship a fallback draft.
export async function readProposal() {
  try {
    const result = proposal.safeParse(JSON.parse(await getPlatformSetting('build_founding_v2', 'null')))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
