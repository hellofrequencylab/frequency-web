import { z } from 'zod'

export const MAX_MAP_BYTES = 96 * 1024
const MAX_IDEAS = 240
const key = z.string().regex(/^[a-z0-9_-]{1,48}$/i)
const offset = z.number().finite().min(-50000).max(50000).optional()
const ideaSchema = z.object({
  id: key, parent: key.nullable(), label: z.string().trim().min(1).max(100),
  note: z.string().max(3000).default(''), url: z.string().trim().max(1024).refine(url => {
    if (!url) return true
    try { return /^https:\/\//i.test(url) && !!new URL(url).hostname } catch { return false }
  }).default(''),
  folded: z.boolean().optional(), dx: offset, dy: offset,
  // Set by the guided questions (./guide.ts). `side` says whose action a branch is, `icon` is a name from its list.
  side: z.enum(['left', 'right']).optional(), icon: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
})
/** What the guided questions add to a map: what it is about, its two sides and, when chosen, a Space's color. */
const guideSchema = z.object({
  kind: z.enum(['business', 'system', 'product', 'project', 'campaign']),
  sides: z.tuple([z.string().trim().min(1).max(40), z.string().trim().min(1).max(40)]),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
})
const mapSchema = z.object({
  version: z.literal(1),
  ideas: z.array(ideaSchema).min(1).max(MAX_IDEAS),
  links: z.array(z.object({ from: key, to: key, label: z.string().trim().max(80) })).max(480),
  guide: guideSchema.optional(),
})
export type Idea = z.infer<typeof ideaSchema>
export type Mindmap = z.infer<typeof mapSchema>
export type Guide = z.infer<typeof guideSchema>
type Point = { x: number; y: number }

export function idea(id: string, parent: string | null, text: string): Idea {
  const label = Array.from(text.trim())
  return { id, parent, label: label.length > 60 ? label.slice(0, 59).join('') + '…' : text.trim(),
    note: label.length > 60 ? text : '', url: '' }
}

/** Reject an entire invalid document, including dangling links and cycles, before loading it. */
export function readMap(input: unknown): Mindmap {
  const parsed = mapSchema.safeParse(input)
  if (!parsed.success) throw Error('Check the map format, label lengths and HTTPS links.')
  const doc = parsed.data
  if (new TextEncoder().encode(JSON.stringify(doc)).byteLength > MAX_MAP_BYTES) {
    throw Error('Split this map into smaller maps under 96 KB.')
  }
  const ids = new Map(doc.ideas.map(n => [n.id, n]))
  if (ids.size !== doc.ideas.length || doc.ideas[0].id !== 'root' || doc.ideas[0].parent !== null) {
    throw Error('Each map needs a single center and unique ideas.')
  }
  for (const n of doc.ideas) {
    let node = n
    let depth = 0
    while (node.id !== 'root') {
      const p = node.parent && ids.get(node.parent)
      if (!p || ++depth > 16) throw Error('Check branch parents. Use at most 16 levels and avoid loops.')
      node = p
    }
  }
  const seen = new Set<string>()
  for (const link of doc.links) {
    const pair = link.from + ':' + link.to
    if (!ids.has(link.from) || !ids.has(link.to) || link.from === link.to || seen.has(pair)) {
      throw Error('Each connection needs two different ideas and can only appear once.')
    }
    seen.add(pair)
  }
  return doc
}

/** Headings, indented bullets and prose use the same hierarchy as the System Map importer.
 * Explicit arrows can reference a unique idea elsewhere in the note, in either order. */
export function parseNotes(name: string, raw: string, split = true): Mindmap {
  if (raw.length > 30000) throw Error('Paste up to 30,000 characters at a time.')
  const center = name.trim() || 'Untitled map'
  const doc: Mindmap = { version: 1, ideas: [{ ...idea('root', null, ''), label: center }], links: [] }
  const headings: { level: number; id: string }[] = []
  const stack: { level: number; id: string }[] = []
  const refs = new Map<string, string | null>()
  const normalized = (s: string) => s.trim().toLowerCase().replace(/[.!?]+$/, '')
  const pending: string[][] = []
  function add(text: string, parent: string) {
    if (doc.ideas.length === MAX_IDEAS) throw Error('Split the note into maps of up to 240 ideas.')
    if (text.length > 3000) throw Error('Split a long thought into shorter sentences or bullets.')
    const id = 'n' + doc.ideas.length
    const n = idea(id, parent, text)
    doc.ideas.push(n)
    const key = normalized(text)
    refs.set(key, refs.has(key) ? null : id)
    return id
  }
  for (const line of raw.replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) continue
    const heading = line.trim().match(/^(#{1,6})\s+(.+)$/)
    const level = line.match(/^\s*/)![0].replace(/\t/g, '    ').length
    const text = heading ? heading[2] : line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/, '')
    if (heading) {
      stack.length = 0
      while (headings.length && headings.at(-1)!.level >= heading[1].length) headings.pop()
    } else {
      while (stack.length && stack.at(-1)!.level >= level) stack.pop()
      if (/->|→/.test(text)) {
        const parts = text.split(/(?:->|→)/u).map(s => s.trim())
        if (parts.some(p => !p)) throw Error('Add an idea on both sides of each arrow.')
        pending.push(parts)
        continue
      }
    }
    const parent = stack.at(-1)?.id ?? headings.at(-1)?.id ?? 'root'
    const pieces = !heading && split && text === line.trim() ? text.split(/(?<=[.!?])\s+/u) : [text]
    let id = ''
    for (const thought of pieces) id = add(thought, parent)
    if (heading) headings.push({ id, level: heading[1].length })
    else stack.push({ id, level })
  }
  for (const sequence of pending) {
    const ids = sequence.map(text => {
      const match = refs.get(normalized(text))
      if (match === null) throw Error('The arrow to “' + text + '” is ambiguous. Give the two ideas different names.')
      return match ?? add(text, 'root')
    })
    for (let i = 1; i < ids.length; i++) doc.links.push({ from: ids[i - 1], to: ids[i], label: '' })
  }
  return readMap(doc)
}

export function branch(doc: Mindmap, id: string): Set<string> {
  const ids = new Set([id])
  for (const parent of ids) for (const n of doc.ideas) if (n.parent === parent) ids.add(n.id)
  return ids
}

export function prune(doc: Mindmap, id: string): Mindmap {
  if (id === 'root') throw Error('Keep the center of the map.')
  const cut = branch(doc, id)
  return { ...doc, ideas: doc.ideas.filter(n => !cut.has(n.id)),
    links: doc.links.filter(l => !cut.has(l.from) && !cut.has(l.to)) }
}

export function editIdea(doc: Mindmap, id: string, fields: Partial<Omit<Idea, 'id'>>): Mindmap {
  return { ...doc, ideas: doc.ideas.map(n => n.id === id ? { ...n, ...fields } : n) }
}

/** Siblings are drawn around the ring in document order, so trading places with the
 * neighbor reorders the branch. Descendants follow because they find the parent by id. */
export function reorder(doc: Mindmap, id: string, step: -1 | 1): Mindmap {
  const n = doc.ideas.find(v => v.id === id)
  if (!n?.parent) return doc
  const siblings = doc.ideas.filter(v => v.parent === n.parent)
  const other = siblings[siblings.indexOf(n) + step]
  if (!other) return doc
  return { ...doc, ideas: doc.ideas.map(v => v === n ? other : v === other ? n : v) }
}

/** Relabel or turn around one connection. readMap still rejects a duplicate pair. */
export function relink(doc: Mindmap, index: number, edit: { label?: string; reverse?: boolean }): Mindmap {
  return { ...doc, links: doc.links.map((l, i) => i !== index ? l : {
    from: edit.reverse ? l.to : l.from, to: edit.reverse ? l.from : l.to, label: edit.label ?? l.label,
  }) }
}

export type Placed = Idea & Point & { depth: number; color: number; children: number }
/** Give each branch angular room in proportion to its visible leaves. Size each ring by
 * its tightest gap. Moving a branch translates all descendants without rewriting them. */
export function layout(doc: Mindmap): Placed[] {
  const children = (id: string) => doc.ideas.filter(n => n.parent === id)
  const weight = new Map<string, number>()
  function visit(n: Idea): number {
    const count = n.folded ? 1 : children(n.id).reduce((sum, kid) => sum + visit(kid), 0) || 1
    weight.set(n.id, count)
    return count
  }
  const root = doc.ideas[0]
  visit(root)
  type Slot = { n: Idea; depth: number; angle: number; color: number; shift: Point }
  const slots: Slot[] = []
  function place(n: Idea, start: number, arc: number, depth: number, color: number, parent: Point) {
    const shift = { x: parent.x + (n.dx ?? 0), y: parent.y + (n.dy ?? 0) }
    slots.push({ n, depth, angle: start + arc / 2, color, shift })
    if (n.folded) return
    let edge = start
    children(n.id).forEach((kid, i) => {
      const span = arc * weight.get(kid.id)! / weight.get(n.id)!
      place(kid, edge, span, depth + 1, depth ? color : i % 5, shift)
      edge += span
    })
  }
  place(root, -Math.PI, 2 * Math.PI, 0, -1, { x: 0, y: 0 })
  const radii = [0]
  for (let i = 1; i <= Math.max(...slots.map(s => s.depth)); i++) {
    const ring = slots.filter(s => s.depth === i)
    let r = radii[i - 1] + 212
    if (ring.length > 1) ring.forEach((node, j) => {
      const next = ring[(j + 1) % ring.length]
      const gap = (next.angle - node.angle + 2 * Math.PI) % (2 * Math.PI)
      r = Math.max(r, 100 / Math.sin(gap / 2))
    })
    radii.push(r)
  }
  return slots.map(({ n, depth, angle, color, shift }) => ({
    ...n, depth, color, children: children(n.id).length,
    x: Math.round(Math.cos(angle) * radii[depth] + shift.x),
    y: Math.round(Math.sin(angle) * radii[depth] + shift.y),
  }))
}

/** The portable Map Studio saved its editable outline inside a JSON seed. Read only that
 * text. No markup, scripts, style or storage instructions enter a browsing context. */
export function fromPortableFile(raw: string): Mindmap {
  if (raw.length > 1024 * 1024) throw Error('Choose a Map Studio export under 1 MB.')
  const seed = /<script id="studio-seed" type="application\/json">([^<]*)<\/script>/.exec(raw)
  if (!seed) throw Error('Missing map data.')
  const data = z.object({ text: z.string().max(30000) }).parse(JSON.parse(seed[1]))
  const doc: Mindmap = { version: 1, ideas: [idea('root', null, 'My map')], links: [] }
  const stack = ['root']
  for (const line of data.text.split(/\r?\n/)) {
    const text = line.trim()
    if (!text) continue
    if (text.startsWith('# ')) { doc.ideas[0].label = text.slice(2).trim(); continue }
    if (text.startsWith('= ')) { doc.ideas[0].note = text.slice(2).trim(); continue }
    const [head, ...fields] = text.split('|').map(s => s.trim())
    const link = /^([~?] )?\[([^\]]+)\]\s*(?:->|→)\s*\[([^\]]+)\]$/.exec(head)
    if (link) {
      doc.links.push({ from: link[2], to: link[3], label: (link[1] ?? '') + fields.join(' · ') })
      continue
    }
    const node = /^-\s+([~?] )?\[([^\]]+)\]\s+(.+)$/.exec(head)
    if (!node) throw Error('Unsupported legacy outline.')
    const depth = Math.floor(line.match(/^\s*/)![0].replace(/\t/g, '  ').length / 2)
    if (!stack[depth]) throw Error('Missing branch.')
    doc.ideas.push({ id: node[2], parent: stack[depth], label: (node[1] ?? '') + node[3], note: fields.filter(Boolean).join('\n'), url: '' })
    stack.length = depth + 1
    stack.push(node[2])
  }
  return readMap(doc)
}
