import { outlineFromWords, type AuthorWords, type AUTHOR_LAYOUTS } from '@/lib/sites/editor/vera-authoring'
import { inlineHtmlToText, sanitizeBlockContent, sanitizeBlockStyle, sanitizeInlineHtml, type BlockStyle } from '@/lib/entity-blocks/block-content'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { addNodeRow } from '@/lib/entity-blocks/node-row-ops'
import { addNode, setNodeContent, setNodeStyle } from '@/lib/entity-blocks/node-ops'
import { addRow, placeBlock, placedIds, setBlockContent, setBlockStyle, type BuilderLayout } from '@/lib/entity-blocks/rows-ops'

export type SpaceDraft = NodeLayout | BuilderLayout
type Addition = { id: string; props: Record<string, unknown>; style?: BlockStyle }
type Result = { next: SpaceDraft; additions: Addition[] } | { error: string }

export function eventDestinations(events: { href?: string; label: string }[]) {
  const bySlug = new Map<string, string>()
  for (const event of events) {
    const slug = event.href?.match(/^\/events\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)?.[1]
    if (slug && event.label.trim()) bySlug.set(slug, event.label)
  }
  return Array.from(bySlug, ([slug, label]) => ({ slug, label }))
}

function spaceStyle(id: string, layout: keyof typeof AUTHOR_LAYOUTS) {
  if (layout === 'theme') return undefined
  if (layout === 'quiet') return sanitizeBlockStyle({ align: 'center' })
  if (id === 'displayHeading') return sanitizeBlockStyle({ text: { size: 'xl', weight: 'bold', color: 'accent' } })
  if (id === 'callout') return sanitizeBlockStyle({ align: 'center', textByRole: { heading: { weight: 'bold' } } })
  return sanitizeBlockStyle({ background: true, pad: 'md' })
}

// Keep the same word limits as the website editor. A Space has different blocks and links.
export function buildSpaceAdditions(
  base: SpaceDraft,
  palette: ReadonlySet<string>,
  destinations: string[],
  words: AuthorWords,
  layout: keyof typeof AUTHOR_LAYOUTS,
): Result {
  const outline = outlineFromWords(words, layout, { first: false, destinations })
  if ('error' in outline) return words.page && !destinations.includes(words.page)
    ? { error: 'Choose a listed event for your button.' }
    : outline
  const { title, lead, story, invite, button, page } = words
  const prose = [lead, story].filter(s => s.trim()).join('\n\n')
  const sections: { id: string; raw: Record<string, string> }[] = [
    { id: 'displayHeading', raw: { text: title } },
  ]
  if (prose) sections.push({ id: 'prose', raw: { text: prose } })
  if (invite.trim()) sections.push({ id: 'callout', raw: { title: invite, ...(page ? { buttonLabel: button, buttonUrl: '/events/' + page } : {}) } })

  let next = base
  const additions: Addition[] = []
  for (const { id, raw } of sections) {
    if (!palette.has(id)) return { error: 'One of these blocks is unavailable on this page.' }
    const props = sanitizeBlockContent(id, raw)
    if (!props || Object.entries(raw).some(([key, value]) => {
      if (key === 'buttonUrl') return props[key] !== value
      // All three views render through the inline HTML sanitizer, including plain callout labels.
      return inlineHtmlToText(sanitizeInlineHtml(props[key])) !== value.trim()
    })) return { error: 'Use plain text without HTML and choose a listed event for the button.' }
    const style = spaceStyle(id, layout)
    const full = { error: 'There is no room for all these blocks. Free up space or add fewer sections.' }
    if ('bench' in next) {
      const rows = addNodeRow(next)
      if (rows.rows.length !== next.rows.length + 1) return full
      const added = addNode(rows, id, rows.rows[next.rows.length].id, 0)
      if (!added.nid) return full
      next = setNodeStyle(setNodeContent(added.layout, added.nid, props), added.nid, style)
    } else {
      // The older editor moves a block on reuse. Never move it or replace hidden or benched work.
      if (placedIds(next.rows).has(id) || next.hidden.includes(id) || next.content?.[id] || next.style?.[id]) {
        const name = id === 'displayHeading' ? 'display heading' : id === 'prose' ? 'paragraph' : 'callout'
        return { error: 'This page already has a ' + name + '. Edit that block directly to keep your existing work.' }
      }
      const rows = addRow(next)
      if (rows.rows.length !== next.rows.length + 1) return full
      const added = placeBlock(rows, id, rows.rows[next.rows.length].id, 0)
      if (!placedIds(added.rows).has(id)) return full
      next = setBlockStyle(setBlockContent(added, id, props), id, style)
    }
    additions.push({ id, props, style })
  }
  return { next, additions }
}
