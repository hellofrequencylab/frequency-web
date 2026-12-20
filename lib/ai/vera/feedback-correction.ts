import 'server-only'
import { createTicket, getTicketForViewer } from '@/lib/support/store'
import { getAllArticles } from '@/lib/help/content'
import { guideRevision, verifiedRevisions } from './article-review'
import { FEEDBACK, type Feedback } from './outcomes'

// A member-written note stays in the member’s private support thread. Keep
// text out of the ticket subject (used by support summaries) and analytics.
export async function fileCorrection(profileId: string, reason: Feedback, note: string, refs: unknown) {
  if (typeof reason !== 'string' || reason === 'helpful' || !Object.hasOwn(FEEDBACK, reason) ||
    typeof note !== 'string' || !note.trim() || note.length > 500) return null
  const published = Array.isArray(refs) && refs.length && refs.length <= 6 ? await getAllArticles() : []
  const verified = new Set(verifiedRevisions(refs, published))
  const guides = published.filter(article => verified.has(guideRevision(article)))
    .map(article => article.title + ' · ' + guideRevision(article).split('.')[1].slice(0, 10))
  const body = [FEEDBACK[reason], ...guides, '', note.trim()].join('\n')
  const ticket = await createTicket({ profileId, type: 'feedback', subject: 'Vera answer correction', body })
  // The ticket and its first message are separate writes. Only acknowledge
  // the note after the member can actually read it in their own thread.
  const thread = await getTicketForViewer(ticket.id, profileId).catch(() => null)
  const confirmed = !!thread?.messages.some(m => m.authorId === profileId && m.authorKind === 'member' && m.body === body)
  return { id: ticket.id, confirmed }
}
