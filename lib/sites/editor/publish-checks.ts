import type { Config, Data } from '@/lib/page-editor/types'
import type { WebsiteSnapshot } from './state'
import { blockMissingNumbers, isInfographicType } from '@/lib/infographics/envelope'

// THE PUBLISH MODAL'S CHECKS (design_handoff/frequency/templates/admin/Page Editor.html: "Every image has alt
// text", "Page title and description set"). PURE reads of the draft the editor already holds: nothing is
// saved, validated or blocked here. A failed check is a warning beside Publish, never a gate.
//
// ALT TEXT. A block (or an item of a block's array field) is image-bearing when its field definitions carry
// an `alt` field, the editor's convention beside every image field. It is missing alt text when one of its
// image-like fields holds an address and the `alt` value is empty. Nested blocks (slots) are walked too.

const IMAGE_KEY = /image|img|src|photo|picture|poster|media|logo|avatar|cover/i
const ADDRESS = /^(https?:|\/|data:image)/i

type FieldMap = Record<string, { type?: string; arrayFields?: FieldMap } | undefined>
type Block = { type: string; props: Record<string, unknown> }

function isBlock(value: unknown): value is Block {
  return !!value && typeof value === 'object' && typeof (value as Block).type === 'string' && !!(value as Block).props && typeof (value as Block).props === 'object'
}

function hasImage(values: Record<string, unknown>, fields: FieldMap): boolean {
  return Object.keys(fields).some((key) => key !== 'alt' && IMAGE_KEY.test(key) && typeof values[key] === 'string' && ADDRESS.test((values[key] as string).trim()))
}

function emptyAlt(values: Record<string, unknown>): boolean {
  return typeof values.alt !== 'string' || values.alt.trim() === ''
}

/** One count per image with an address and no alt text. */
function countIn(values: Record<string, unknown>, fields: FieldMap): number {
  let missing = 0
  if (fields.alt && hasImage(values, fields) && emptyAlt(values)) missing += 1
  for (const [key, field] of Object.entries(fields)) {
    if (field?.type !== 'array' || !field.arrayFields || !Array.isArray(values[key])) continue
    for (const item of values[key] as unknown[]) {
      if (item && typeof item === 'object') missing += countIn(item as Record<string, unknown>, field.arrayFields)
    }
  }
  return missing
}

function walk(blocks: unknown[], config: Config, seen: Set<unknown>): number {
  let missing = 0
  for (const block of blocks) {
    if (!isBlock(block) || seen.has(block)) continue
    seen.add(block)
    const fields = (config.components[block.type]?.fields ?? {}) as FieldMap
    missing += countIn(block.props, fields)
    for (const value of Object.values(block.props)) {
      if (Array.isArray(value) && value.some(isBlock)) missing += walk(value, config, seen)
    }
  }
  return missing
}

/** Images in this document that carry an address but no alt text. */
export function missingAltText(doc: Data, config: Config): number {
  return walk(doc.content as unknown[], config, new Set())
}

/** Sections a starter kit placed that the owner has not touched yet (`sample: true`), nested blocks included. */
export function sampleSections(doc: Data): number {
  let count = 0
  const visit = (blocks: unknown[], seen: Set<unknown>) => {
    for (const block of blocks) {
      if (!isBlock(block) || seen.has(block)) continue
      seen.add(block)
      if (block.props.sample === true) count += 1
      for (const value of Object.values(block.props)) if (Array.isArray(value) && value.some(isBlock)) visit(value, seen)
    }
  }
  visit(doc.content as unknown[], new Set())
  return count
}

/** A figure with no real number in it: empty, words only, or the kit's "000" placeholder. "0" alone is a real number. */
export function needsNumber(value: unknown): boolean {
  const v = typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
  return !/\d/.test(v) || /^0{2,}$/.test(v)
}

/** The lists of figures a role draws as numbers (BLD-204): the figures row, and the figures beside a quote. */
const NUMBER_LISTS: Record<string, string> = { RoleStats: 'items', RoleProof: 'stats' }

/** Figures on one section that carry what they count but no number. A sample section is counted as sample words,
 *  not here, and a figures row that draws the Space's own numbers (`liveFigures`) has nothing to fill. */
export function sectionNullNumbers(block: { type: string; props: Record<string, unknown> }, options: { liveFigures?: boolean } = {}): number {
  // An infographic (ADR-1739 rule 5): every empty number on it holds Publish, whatever its kind.
  if (isInfographicType(block.type)) return blockMissingNumbers(block)
  const key = NUMBER_LISTS[block.type]
  if (!key || block.props.sample === true) return 0
  if (block.type === 'RoleStats' && block.props.live !== false && options.liveFigures) return 0
  const items = block.props[key]
  if (!Array.isArray(items)) return 0
  return items.filter((item) => !!item && typeof item === 'object' && typeof (item as Record<string, unknown>).label === 'string' && ((item as Record<string, unknown>).label as string).trim() !== '' && needsNumber((item as Record<string, unknown>).value)).length
}

/** Figures across a document (nested blocks too) that still need a number. */
export function nullNumbers(doc: Data, options: { liveFigures?: boolean } = {}): number {
  let count = 0
  const visit = (blocks: unknown[], seen: Set<unknown>) => {
    for (const block of blocks) {
      if (!isBlock(block) || seen.has(block)) continue
      seen.add(block)
      count += sectionNullNumbers(block, options)
      for (const value of Object.values(block.props)) if (Array.isArray(value) && value.some(isBlock)) visit(value, seen)
    }
  }
  visit(doc.content as unknown[], new Set())
  return count
}

/** An element named after a link or button field (the same words Layers uses to call an element an action). */
const ACTION_FIELD = /cta|button|href|link|label$|action/i

/**
 * READING ORDER (LIVE-2600 phase 4). A screen reader and the Tab key follow the block's own order, which is the order of its
 * fields; a drag changes only where things are drawn. A section is out of order when a moved link or button is drawn ahead of
 * an element read before it, so a keyboard lands on the button after words the eye has not reached. Checked on every device
 * that has named placements. Pinned elements are out of the flow and are counted by pinnedElements instead.
 */
export function readingOrderSections(doc: Data, config: Config): number {
  const layout = (doc.root.props?.websiteLayout ?? {}) as Record<string, Record<string, { placements?: Record<string, unknown>; pins?: Record<string, unknown> } | undefined> | undefined>
  let count = 0
  for (const block of doc.content as unknown[]) {
    if (!isBlock(block) || typeof block.props.id !== 'string') continue
    const order = Object.keys(config.components[block.type]?.fields ?? {})
    const entry = layout[block.props.id]
    if (!entry || !order.length) continue
    const outOfOrder = Object.values(entry).some((device) => {
      const placed = Object.entries(device?.placements ?? {}).flatMap(([key, raw]) => {
        const p = raw as { row?: unknown; column?: unknown }
        const [field, item] = key.split('.')
        const index = order.indexOf(field)
        if (!/^[A-Za-z]/.test(key) || index < 0 || typeof p.row !== 'number' || typeof p.column !== 'number' || device?.pins?.[key]) return []
        return [{ read: index * 1000 + Number(item ?? 0), drawn: p.row * 100 + p.column, action: ACTION_FIELD.test(field) }]
      })
      return placed.some((a) => a.action && placed.some((b) => b !== a && b.read < a.read && b.drawn > a.drawn))
    })
    if (outOfOrder) count += 1
  }
  return count
}

/** Elements pinned over a section on any device (the pinned layer): each sits over other content, so its contrast is a person's call. */
export function pinnedElements(doc: Data): number {
  const layout = (doc.root.props?.websiteLayout ?? {}) as Record<string, Record<string, { pins?: Record<string, unknown> } | undefined> | undefined>
  const names = new Set<string>()
  for (const [section, entry] of Object.entries(layout)) for (const device of Object.values(entry ?? {})) for (const name of Object.keys(device?.pins ?? {})) names.add(`${section}:${name}`)
  return names.size
}

export interface PublishCheck {
  ok: boolean
  text: string
}

/** The modal's checks over every page in the draft, in the design's words when they pass. */
export function publishChecks(pages: { label: string; doc: Data; seo: { title: string; description: string } }[], config: Config, options: { otherChanged?: string[]; liveFigures?: boolean } = {}): PublishCheck[] {
  const altMissing = pages.reduce((sum, p) => sum + missingAltText(p.doc, config), 0)
  // A blank title falls back to "Page | Site" on the live page, so only a missing description is a gap.
  const sampleCount = pages.reduce((sum, p) => sum + sampleSections(p.doc), 0)
  const numberCount = pages.reduce((sum, p) => sum + nullNumbers(p.doc, { liveFigures: options.liveFigures }), 0)
  const noSeo = pages.filter((p) => !p.seo.description.trim()).map((p) => p.label)
  const orderCount = pages.reduce((sum, p) => sum + readingOrderSections(p.doc, config), 0)
  const pinCount = pages.reduce((sum, p) => sum + pinnedElements(p.doc), 0)
  return [
    altMissing === 0
      ? { ok: true, text: 'Every image has alt text' }
      : { ok: false, text: `${altMissing} ${altMissing === 1 ? 'image needs' : 'images need'} alt text` },
    noSeo.length === 0
      ? { ok: true, text: 'Page title and description set' }
      : { ok: false, text: `Add a search description to ${noSeo.length <= 3 ? noSeo.join(', ') : `${noSeo.length} pages`}` },
    // A kit's pages start as sample words. Said once, as a warning: the owner may keep them on purpose.
    ...(sampleCount > 0 ? [{ ok: false, text: `${sampleCount} ${sampleCount === 1 ? 'section still has' : 'sections still have'} sample words from a starter kit` }] : []),
    // A figure with no number reads as a gap on the live page (BLD-204): the new builder holds Publish until it is filled.
    ...(numberCount > 0 ? [{ ok: false, text: `${numberCount} ${numberCount === 1 ? 'figure needs' : 'figures need'} a number` }] : []),
    // A moved button read out of visual order (LIVE-2600 phase 4): a warning, never a gate.
    ...(orderCount > 0 ? [{ ok: false, text: `${orderCount} ${orderCount === 1 ? 'section has' : 'sections have'} a moved button or link out of reading order: screen readers and the Tab key reach it before the words above it` }] : []),
    // A pinned element sits over other content (the pinned layer's overlap check): its contrast needs a look.
    ...(pinCount > 0 ? [{ ok: false, text: `${pinCount} pinned ${pinCount === 1 ? 'element sits' : 'elements sit'} over other content: check ${pinCount === 1 ? 'it reads' : 'they read'} clearly` }] : []),
    // The design's third check: publishing sends the whole website, so OTHER pages' unpublished changes go live
    // too. Said as a warning, never a gate. Only when the caller names them (the Frequency modal).
    ...(options.otherChanged?.length ? [{ ok: false, text: `${options.otherChanged.length <= 3 ? options.otherChanged.join(', ') : `${options.otherChanged.length} other pages`} ${options.otherChanged.length === 1 ? 'page has' : 'have'} unpublished changes that go live too` }] : []),
  ]
}

/** What a draft holds that its published version does not, as the change log's human labels (the Frequency
 *  publish modal and badge). The editor seeds its log with these when it opens on unpublished work, then adds
 *  each edit's own label ("Edited Hero") as it happens. Comments never count: they are not published. */
export function pendingChangeLabels(draft: WebsiteSnapshot, published: WebsiteSnapshot | null): string[] {
  const labels: string[] = []
  for (const page of draft.pages) {
    const live = published?.pages.find((p) => p.slug === page.slug)
    if (!live || JSON.stringify({ ...page, comments: [] }) !== JSON.stringify(live)) labels.push(`Updated ${page.label}`)
  }
  for (const page of published?.pages ?? []) if (!draft.pages.some((p) => p.slug === page.slug)) labels.push(`Removed page ${page.label}`)
  if (JSON.stringify(draft.pages.map(({ slug, label }) => ({ slug, label }))) !== JSON.stringify(published?.pages.map(({ slug, label }) => ({ slug, label })))) labels.push('Navigation')
  if (JSON.stringify(draft.chrome) !== JSON.stringify(published?.chrome)) labels.push('Header and footer')
  if (JSON.stringify(draft.brand) !== JSON.stringify(published?.brand)) labels.push('Brand settings')
  if (draft.theme !== published?.theme) labels.push('Theme')
  if (JSON.stringify(draft.look ?? null) !== JSON.stringify(published?.look ?? null)) labels.push('Global styles')
  return labels
}
