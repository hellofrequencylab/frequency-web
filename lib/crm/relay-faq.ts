import { needsPersonalReview } from '@/lib/concierge/question-review'
import type { SpaceFaqItem } from '@/lib/spaces/content-data'

export type FaqReference = {
  reason?: 'personal' | 'ambiguous' | 'missing'
  href: string
  source: Pick<SpaceFaqItem, 'question' | 'answer'> | null
}

type Message = { direction: string; isInternal: boolean; body: string }
const FILLER = new Set('about after also are before can could does for from have hello help how know like need our please tell thank thanks that the their this want what when where which with would you your'.split(' '))
function terms(text: string) {
  const tokens = text.slice(0, 1600).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]{3,}/gu) ?? []
  return new Set(tokens.filter(token => !FILLER.has(token)))
}

// Match locally against operator FAQs. No model call and no transcript sent to another service.
// If two questions match equally well, defer to a human instead of guessing.
export function referenceForReply(messages: Message[], faqs: SpaceFaqItem[], href: string): FaqReference | undefined {
  if (messages.length >= 500) return // The reader may have truncated this thread.
  const last = [...messages].reverse().find(m => !m.isInternal && m.direction !== 'internal')
  if (!last || last.direction !== 'inbound' || !last.body.trim()) return
  if (needsPersonalReview(last.body)) return { source: null, href, reason: 'personal' }
  const incoming = terms(last.body)
  let score = 0
  let source: FaqReference['source'] = null
  for (const { question, answer } of faqs) {
    if (!answer.trim()) continue
    const keys = terms(question)
    const overlap = [...keys].filter(k => incoming.has(k)).length
    if (!overlap || overlap < Math.min(keys.size, 2) || overlap * 2 < keys.size) continue
    const rank = overlap * 2 + overlap / keys.size
    if (rank === score) source = null
    if (rank > score) {
      source = { question, answer: answer.trim() }
      score = rank
    }
  }
  return source ? { source, href } : { source: null, href, reason: score ? 'ambiguous' : 'missing' }
}
