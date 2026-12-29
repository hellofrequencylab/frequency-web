// THE EMAIL EDITOR, PURE HALF (EMAIL-192, canvas D3 / D4 / P3 / P4 / P5). One editor for every Space email: the
// email is a single column of blocks on the node document (lib/entity-blocks/node-tree.ts), each block owns its
// own words, and Plain or Theme is only how it is dressed. This module holds what needs no I/O: reading a stored
// document as a list of blocks and writing the list back, turning an older plain email into blocks, the merge
// chips, the / menu, the live checks and the save words. The server re-checks everything on save and on send.

import type { BlockNode, NodeLayout } from '@/lib/entity-blocks/node-tree'
import { MERGE_TAG_VARIABLES } from '@/lib/email-studio/types'

export type EditorBlock = BlockNode

/** The blocks of a document, top to bottom (an email is one column; benched blocks are not part of it). */
export function editorBlocks(doc: NodeLayout | null | undefined): EditorBlock[] {
  if (!doc) return []
  const out: EditorBlock[] = []
  for (const row of doc.rows ?? []) for (const cell of row.cells ?? []) for (const node of cell ?? []) if (node && !node.hidden) out.push(asEmailBlock(node))
  return out
}

/** EMAIL-238: a Gallery written before the email Gallery existed was the web `gallery`, which no email draws and the
 *  save drops. It opens as the email Gallery (`photoGrid`) with the same photos, so nothing written is lost. */
function asEmailBlock(node: EditorBlock): EditorBlock {
  if (node.type !== 'gallery') return node
  const raw = Array.isArray(node.content?.images) ? (node.content.images as unknown[]) : []
  const images = raw.map((im) => (typeof im === 'string' ? im : im && typeof im === 'object' && typeof (im as { src?: unknown }).src === 'string' ? (im as { src: string }).src : null)).filter((u): u is string => !!u)
  return { nid: node.nid, type: 'photoGrid', content: images.length ? { images } : {} }
}

/** The photos of an email Gallery, as URLs. */
export function galleryPhotos(block: EditorBlock): string[] {
  const raw = Array.isArray(block.content?.images) ? (block.content.images as unknown[]) : []
  return raw.filter((u): u is string => typeof u === 'string' && u.length > 0)
}

/** The blocks written back as a document: one row per block, so moving a block is moving a row. Rows are named
 *  after their block, so the same email always writes the same rows. */
export function editorDoc(blocks: readonly EditorBlock[], bench: readonly EditorBlock[] = []): NodeLayout {
  return {
    rows: blocks.map((b) => ({ id: `r${b.nid.slice(1)}`, columns: 1, cells: [[b]] })),
    bench: [...bench],
  }
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeText = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c])

let seq = 0
/** A fresh block id in the node document's shape. `taken` keeps it unique within the email. */
export function newBlockId(taken: Iterable<string> = []): string {
  const used = new Set(taken)
  let id = ''
  do {
    seq = (seq + 1) % 1_000_000
    id = `n${(Date.now().toString(36) + seq.toString(36)).slice(-10).padStart(10, '0')}`
  } while (used.has(id))
  return id
}

/** An older plain email (words in `campaigns.body`) as blocks: one Text block per paragraph. */
export function blocksFromText(body: string, taken: Iterable<string> = []): EditorBlock[] {
  const ids = new Set(taken)
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const nid = newBlockId(ids)
      ids.add(nid)
      return { nid, type: 'text', content: { text: escapeText(p).replace(/\n/g, '<br>') } }
    })
}

// ── Merge chips ─────────────────────────────────────────────────────────────────────────────────────────

/** "{{contact.first_name}}" shows as a chip that reads "first name" (canvas `.tok`). */
export function tokenWord(token: string): string {
  const v = MERGE_TAG_VARIABLES.find((m) => m.token === token)
  return (v?.label ?? token.split('.').pop() ?? token).toLowerCase()
}

const TOKEN_RE = /\{\{\s*([a-z]+\.[a-z_]+)\s*(?:\|[^}]*)?\}\}/g

/** Stored HTML to the HTML the editor shows: each merge tag becomes a chip the cursor steps over. */
export function htmlForEditing(html: string): string {
  return html.replace(TOKEN_RE, (_m, token: string) => `<span class="tok" contenteditable="false" data-tok="${escapeText(token)}">${escapeText(tokenWord(token))}</span>`)
}

/** The editor's HTML back to stored HTML: every chip becomes its merge tag again. */
export function htmlForSaving(html: string): string {
  return html
    .replace(/<span[^>]*data-tok="([a-z]+\.[a-z_]+)"[^>]*>[\s\S]*?<\/span>/g, (_m, token: string) => `{{${token}}}`)
    .replace(/(<br>\s*)+$/, '')
    .trim()
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

/** The words of a block with the tags taken out, for the checks and for Vera. Plain text, never drawn as HTML:
 *  tags come out until none are left (a tag split around another cannot rebuild itself), and each entity is
 *  decoded once in a single pass, so `&amp;lt;` reads as `&lt;`, not `<`. */
export function plainWords(html: string): string {
  let text = html.replace(/<br\s*\/?>/gi, '\n')
  for (let prev = ''; prev !== text; ) {
    prev = text
    text = text.replace(/<[^<>]*>/g, '')
  }
  return text.replace(/[<>]/g, '').replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_m, name: string) => ENTITIES[name] ?? '').trim()
}

// ── The / menu (D3) and Add a block (P4) ────────────────────────────────────────────────────────────────

export interface AddChoice {
  /** The registry block id this adds, or `vera` for Ask Vera. */
  type: string
  label: string
  hint: string
  group: 'Words' | 'Pictures' | 'Live from your Space' | 'Saved and more'
  /** Words someone might type after the slash. */
  words: string
}

export const ADD_CHOICES: readonly AddChoice[] = [
  { type: 'heading', label: 'Heading', hint: 'A big line to start a part', group: 'Words', words: 'heading title' },
  { type: 'text', label: 'Text', hint: 'A paragraph of your words', group: 'Words', words: 'text paragraph words' },
  { type: 'quote', label: 'Quote', hint: 'Someone else in their words', group: 'Words', words: 'quote' },
  { type: 'image', label: 'Image', hint: 'One photo, full width', group: 'Pictures', words: 'image photo picture' },
  { type: 'photoHero', label: 'Banner', hint: 'A headline over a photo', group: 'Pictures', words: 'banner hero' },
  { type: 'photoGrid', label: 'Gallery', hint: 'Two or three photos to a row', group: 'Pictures', words: 'gallery photos grid' },
  { type: 'eventCard', label: 'Event', hint: 'Pulls live from your calendar', group: 'Live from your Space', words: 'event calendar rsvp' },
  { type: 'circleCard', label: 'Circle', hint: 'A Circle people can join', group: 'Live from your Space', words: 'circle group' },
  { type: 'productCard', label: 'Product', hint: 'Something from your shop', group: 'Live from your Space', words: 'product shop' },
  { type: 'button', label: 'Button', hint: 'One clear thing to tap', group: 'Saved and more', words: 'button link cta' },
  { type: 'divider', label: 'Divider', hint: 'A quiet line between parts', group: 'Saved and more', words: 'divider line break' },
]

export const ADD_GROUPS: readonly AddChoice['group'][] = ['Words', 'Pictures', 'Live from your Space', 'Saved and more']

/** The choices a typed query finds, best first. An empty query lists everything. */
export function findChoices(query: string): AddChoice[] {
  const q = query.trim().toLowerCase().replace(/^\//, '')
  if (!q) return [...ADD_CHOICES]
  return ADD_CHOICES.filter((c) => c.label.toLowerCase().startsWith(q) || c.words.split(' ').some((w) => w.startsWith(q)))
}

/** The Ask Vera line under a search: "Ask Vera: write an event invite" for a match, "Write about parking" for none. */
export function veraLineFor(query: string, found: readonly AddChoice[]): string {
  const q = query.trim().replace(/^\//, '')
  if (found.length > 0) return `Ask Vera: write ${found[0].type === 'eventCard' ? 'an event invite' : `about ${found[0].label.toLowerCase()}`}`
  return `Write about ${q.replace(/^(something )?about /i, '')}`
}

/** What a block is called in its toolbar, its toast and its Design panel. */
export function blockName(type: string): string {
  const hit = ADD_CHOICES.find((c) => c.type === type)
  if (hit) return hit.label
  if (type === 'prose') return 'Text'
  if (type === 'displayHeading') return 'Heading'
  if (type === 'callout') return 'Callout'
  if (type === 'features') return 'Features'
  if (type === 'editorial') return 'Section'
  if (type === 'cardGrid') return 'Cards'
  return 'Block'
}

/** Whether a block's words are written right on the email (rich text or a heading line). */
export const RICH_TYPES: ReadonlySet<string> = new Set(['text', 'prose'])
export const LINE_TYPES: ReadonlySet<string> = new Set(['heading', 'displayHeading'])

// ── Checks (D3 side panel, P3 sheet) ────────────────────────────────────────────────────────────────────

export type CheckState = 'pass' | 'look' | 'fix'
export interface EditorCheck {
  key: string
  label: string
  state: CheckState
  /** The one-tap fix the row offers, when there is one. */
  fix?: 'alt' | 'link' | 'subject' | 'preview'
  /** The block the fix goes to. */
  nid?: string
}

/** A phone shows about this much of a subject. */
export const PHONE_SUBJECT_MAX = 50
/** Gmail clips a message past this size. */
export const GMAIL_CLIP_KB = 102

function linkOpens(raw: unknown): boolean {
  if (typeof raw !== 'string' || !raw.trim()) return false
  if (raw.startsWith('{{')) return true
  try {
    const u = new URL(raw.trim())
    return (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') && (u.protocol === 'mailto:' || u.hostname.includes('.'))
  } catch {
    return false
  }
}

/** Links written inside rich text, for the "Every link opens" check. */
function inlineLinks(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1])
}

export interface CheckFacts {
  subject: string
  preheader: string
  blocks: readonly EditorBlock[]
  /** From the server: the email check's findings (things that stop a send, things to look at) and the size. */
  server?: { fix: string[]; look: string[]; kb: number | null } | null
}

/** The checks in the canvas's order and words. Pure. */
export function editorChecks(f: CheckFacts): EditorCheck[] {
  const subject = f.subject.trim()
  const out: EditorCheck[] = []
  for (const line of f.server?.fix ?? []) out.push({ key: `fix:${line}`, label: line, state: 'fix' })
  const noAlt = f.blocks.find((b) => (b.type === 'image' || b.type === 'photoHero') && typeof b.content?.src === 'string' && b.content.src && !String(b.content?.alt ?? '').trim())
    ?? f.blocks.find((b) => b.type === 'photoHero' && typeof b.content?.image === 'string' && b.content.image && !String(b.content?.alt ?? '').trim())
    ?? f.blocks.find((b) => b.type === 'photoGrid' && galleryPhotos(b).length > 0 && !String(b.content?.alt ?? '').trim())
  const photos = f.blocks.some((b) => b.type === 'image' || b.type === 'photoHero' || b.type === 'photoGrid' || b.type === 'eventCard')
  const badLink = f.blocks.find((b) =>
    (b.type === 'button' && String(b.content?.label ?? '').trim() && !linkOpens(b.content?.url)) ||
    (RICH_TYPES.has(b.type) && inlineLinks(String(b.content?.text ?? '')).some((h) => !linkOpens(h))))
  if (!subject) out.push({ key: 'subject', label: 'Add a subject', state: 'fix', fix: 'subject' })
  if (badLink) out.push({ key: 'links', label: badLink.type === 'button' ? `The link on "${String(badLink.content?.label)}" does not open` : 'A link in your words does not open', state: 'fix', fix: 'link', nid: badLink.nid })
  if (noAlt) out.push({ key: 'alt', label: 'One photo has no description', state: 'look', fix: 'alt', nid: noAlt.nid })
  if (subject) out.push(subject.length <= PHONE_SUBJECT_MAX
    ? { key: 'subject-fit', label: `Subject fits a phone (${subject.length} characters)`, state: 'pass' }
    : { key: 'subject-fit', label: `Subject is ${subject.length} characters. A phone shows about ${PHONE_SUBJECT_MAX}`, state: 'look', fix: 'subject' })
  out.push(f.preheader.trim()
    ? { key: 'preview', label: 'Preview line is set', state: 'pass' }
    : { key: 'preview', label: 'Add a preview line so people see more than the subject', state: 'look', fix: 'preview' })
  if (photos && !noAlt) out.push({ key: 'alt', label: 'Every photo has a description', state: 'pass' })
  if (!badLink) out.push({ key: 'links', label: 'Every link opens', state: 'pass' })
  for (const line of f.server?.look ?? []) out.push({ key: `look:${line}`, label: line, state: 'look' })
  if (f.server && f.server.fix.length === 0 && f.server.look.length === 0) out.push({ key: 'check', label: 'Nothing in it needs a second look', state: 'pass' })
  out.push({ key: 'footer', label: 'Unsubscribe and footer are added', state: 'pass' })
  const kb = f.server?.kb
  if (typeof kb === 'number') out.push(kb <= GMAIL_CLIP_KB
    ? { key: 'size', label: `Size is ${kb} KB. Gmail cuts off over ${GMAIL_CLIP_KB} KB`, state: 'pass' }
    : { key: 'size', label: `Size is ${kb} KB. Gmail cuts off over ${GMAIL_CLIP_KB} KB, so take something out`, state: 'look' })
  out.push({ key: 'dark', label: 'Reads well in dark mode', state: 'pass' })
  return out
}

/** The line above the checks ("7 of 8 passed. You can send, and one thing would help."). Pure. */
export function checksLine(checks: readonly EditorCheck[]): { state: CheckState; lead: string; rest: string } {
  const fix = checks.filter((c) => c.state === 'fix').length
  const look = checks.filter((c) => c.state === 'look').length
  if (fix > 0) return { state: 'fix', lead: `${fix} ${fix === 1 ? 'thing' : 'things'} to fix`, rest: 'before this can go out.' }
  if (look > 0) return { state: 'look', lead: `${checks.length - look} of ${checks.length} passed.`, rest: `You can send, and ${look === 1 ? 'one thing' : `${look} things`} would help.` }
  return { state: 'pass', lead: `All ${checks.length} passed.`, rest: 'This is ready to send.' }
}

// ── Saving ──────────────────────────────────────────────────────────────────────────────────────────────

export type SaveState = 'saved' | 'saving' | 'offline' | 'failed'

/** The words under the title (D3 header): "Draft. Saved just now", "You are offline. Changes are kept on this computer". */
export function saveWords(state: SaveState, phone = false): string {
  if (state === 'offline') return phone ? 'Offline. Changes are kept' : 'You are offline. Changes are kept on this computer'
  if (state === 'failed') return phone ? 'Could not save. Trying again' : 'Draft. Could not save, trying again'
  if (state === 'saving') return phone ? 'Saving' : 'Draft. Saving'
  return phone ? 'Saved just now' : 'Draft. Saved just now'
}

/** How long typing rests before a save goes out. */
export const SAVE_AFTER_MS = 800
/** How many steps back undo keeps. */
export const UNDO_DEPTH = 60

/** The audience in words for the To chip. */
export function audienceWords(filter: { tag?: string | null; segmentId?: string | null; memberSegment?: string | null } | null | undefined): string {
  const seg = filter?.memberSegment ?? ''
  if (seg === 'members') return 'Members'
  if (seg.startsWith('tier:')) return 'Members on one plan'
  if (seg.startsWith('circle:')) return 'People in one Circle'
  if (seg.startsWith('event:')) return 'People going to one event'
  if (filter?.segmentId) return 'A saved audience'
  if (filter?.tag) return `People tagged ${filter.tag}`
  return 'Subscribed members'
}
