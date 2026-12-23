import 'server-only'
import { conciergeAvailable } from './published-questions'
import { getSpaceFaqs, type SpaceFaqItem } from '@/lib/spaces/content-data'

// WHO ANSWERED. A visitor who asked through Concierge is told whether the reply rests on something the
// Space publishes or on a person's own words. A person always sends it. The source is named only when the
// reply still contains the answer as it is published RIGHT NOW, so an old or edited answer never gets the
// link, and nothing the browser sent decides it.

const flat = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase()

/** The published answer this reply quotes in full, or null. The longest wins when one contains another. */
export function quotedAnswer(body: string, faqs: Pick<SpaceFaqItem, 'question' | 'answer'>[]) {
  const words = flat(body)
  return faqs
    .filter(({ question, answer }) => question.trim() && flat(answer).length >= 8 && words.includes(flat(answer)))
    .sort((a, b) => flat(b.answer).length - flat(a.answer).length)[0] ?? null
}

export async function inquiryReplySource(
  space: { id: string; slug: string; status: string; type: string; preferences?: unknown },
  brandName: string,
  body: string,
): Promise<{ line: string; metadata: Record<string, string> }> {
  const person = { line: `A person at ${brandName} wrote this reply.`, metadata: { answered_by: 'person' } }
  // The answer has to be on the public page for the link to mean anything.
  if (!conciergeAvailable(space)) return person
  const quoted = quotedAnswer(body, await getSpaceFaqs(space.id))
  if (!quoted) return person
  const site = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://frequencylocal.com').replace(/\/+$/, '')
  return {
    line: `A person at ${brandName} sent this reply. It includes an answer they publish: ${site}/spaces/${encodeURIComponent(space.slug)}#faq`,
    metadata: { answered_by: 'source', answer_source: quoted.question.trim().slice(0, 200) },
  }
}
