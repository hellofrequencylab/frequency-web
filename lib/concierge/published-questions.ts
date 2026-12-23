import { readTypeKeyedGrid } from '@/lib/entity-blocks/node-projection'
import { readContactFormContent } from '@/lib/spaces/contact-tab'

type PublicSpace = { id: string; status: string; type: string; preferences?: unknown }

// Pass the Space from the *anonymous* public reader, even during manager preview.
// The allow-list is server-only and empty by default. Neither drafts nor an unplaced
// content bag constitute publication. Native hidden nodes are removed by projection.
export function conciergeAvailable(space: PublicSpace | null, allow = process.env.CONCIERGE_SPACE_IDS): boolean {
  if (!space || !space.id || space.type === 'root' || space.status !== 'active') return false
  if (!allow?.split(',').some(id => id.trim() === space.id)) return false
  const prefs = space.preferences as Record<string, unknown> | null
  if (readContactFormContent(prefs).showMessage === false) return false
  const layout = readTypeKeyedGrid(prefs?.profileLayout)
  if (!layout || layout.hidden?.includes('faq')) return false
  const shown = layout.rows?.flatMap(row => row.cells.flat()) ??
    (layout.slots ? Object.values(layout.slots).flat() : layout.order)
  return shown?.includes('faq') === true
}

export function publishedQuestions(
  space: PublicSpace | null, rows: { question: string; answer: string }[] | undefined,
) {
  if (!conciergeAvailable(space)) return undefined
  return rows?.filter(row => row.question.trim() && row.answer.trim())
    .map(({ question, answer }) => ({ question, answer }))
}
