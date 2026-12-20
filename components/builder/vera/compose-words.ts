import type { Config, Data } from '@/lib/page-editor/types'
import { addCards, insertSection } from '@/lib/builder/add'
import { layoutChips } from '@/lib/builder/variants'
import { outlineFromWords } from '@/lib/sites/editor/vera-authoring'

// Use the current picker and its limits. A refused section cancels the entire
// proposal. Only the layout contract survives from the role's sample props.
export function composeWords(doc: Data, config: Config, theme: string, destinations: string[], words: Parameters<typeof outlineFromWords>[0], layout: Parameters<typeof outlineFromWords>[1]): { error: string } | { doc: Data; changed: number } {
  const outline = outlineFromWords(words, layout, { first: !doc.content.length, destinations })
  if ('error' in outline) return outline
  let next = doc
  for (const section of outline.sections) {
    const card = addCards(config, next, { surface: 'site', theme }).find(c => c.role === section.role)
    if (!card || card.disabled) return { error: card?.reason || 'This page cannot take all the sections. Try fewer sections.' }
    const inserted = insertSection(next, config, card.type, next.content.length)
    const added = inserted.doc.content.find(b => b.props.id === inserted.id)
    if (!inserted.id || !added) return { error: 'This page cannot take another section.' }
    const props = { id: inserted.id, layout: added.props.layout, ...section.props }
    if (section.props.variant && !layoutChips(card.type, props, theme)?.chips.some(c => c.id === section.props.variant && !c.blocked)) {
      return { error: 'This layout needs more information. Try the theme layout.' }
    }
    next = { ...inserted.doc, content: inserted.doc.content.map(b => b === added ? { ...b, props } : b) }
  }
  return { doc: next, changed: outline.sections.length }
}
