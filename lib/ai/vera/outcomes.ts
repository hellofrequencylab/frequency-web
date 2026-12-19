// Outcomes are counts. Never capture prompts, answers, event IDs, links, ticket
// subjects, Space slugs, member IDs, or free text in the quality stream.
import { TOPICS } from './recovery'

export const VERA_QUALITY_KIND = 'vera_quality_v1'
export const FEEDBACK = {
  helpful: 'Helpful',
  incorrect: 'Wrong information',
  outdated: 'Out of date',
  irrelevant: 'Missed my question',
  preference: 'Missed a preference',
  failed: 'Action failed',
} as const
export type Feedback = keyof typeof FEEDBACK
export const OUTCOMES = ['answer', 'proposed', 'disabled', 'budget', 'rate', 'daily', 'error', 'confirmed', 'refused'] as const
export type Outcome = typeof OUTCOMES[number]

export function summarizeOutcomes(rows: { props: unknown }[]) {
  const counts = { answers: 0, proposals: 0, confirmed: 0, refused: 0, recovery: 0, helpful: 0, issues: 0 }
  const reasons = new Map<string, number>()
  for (const row of rows) {
    const result = (row.props as { result?: unknown } | null)?.result
    if (typeof result !== 'string') continue
    switch (result) {
      case 'answer': counts.answers++; break
      case 'proposed': counts.proposals++; break
      case 'confirmed': counts.confirmed++; break
      case 'refused': counts.refused++; break
      case 'helpful': counts.helpful++; break
      default: {
        const label = Object.hasOwn(FEEDBACK, result) ? FEEDBACK[result as Feedback] : null
        if (label) counts.issues++
        else if (OUTCOMES.some(x => x === result)) counts.recovery++
        else continue
        const topic = (row.props as { topic?: unknown }).topic
        const area = TOPICS.find(t => t === topic)
        const key = [label || ('Chat recovery · ' + result), area].filter(Boolean).join(' · ')
        reasons.set(key, (reasons.get(key) ?? 0) + 1)
      }
    }
  }
  return { ...counts, reasons: Array.from(reasons).sort((a, b) => b[1] - a[1]) }
}
