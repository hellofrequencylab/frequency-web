import { readMap, type Guide, type Idea, type Mindmap } from './model'

// GUIDED MAPS. A few questions become an ordinary Mindmap, so saving, history, links and team sharing work as they
// do for any other map. `styledMap` then turns that map into what the system map's renderer draws as Exchange,
// Cycle, Orbit and Tree. Pure: no storage, no network.

export type Kind = Guide['kind']
export type Part = { name: string; icon: string; story: string; left: string; leftSteps: string[]; right: string; rightSteps: string[] }
export type Answers = { kind: Kind; name: string; about: string; sides: [string, string]; color?: string; parts: Part[] }

export const MAX_PARTS = 5
export const MAX_STEPS = 8

const part = (name: string, icon: string, left: string, right: string, story = ''): Part =>
  ({ name, icon, story, left, leftSteps: [], right, rightSteps: [] })

type KindInfo = { label: string; hint: string; namePrompt: string; partsPrompt: string; sides: [string, string]; icons: [string, string]; parts: Part[] }
/** Each kind's questions, and a starting point the person edits. The first four parts are chosen to begin with. */
export const KINDS: Record<Kind, KindInfo> = {
  business: {
    label: 'Business', hint: 'How people find you, buy and come back.', namePrompt: 'What is your business called?',
    partsPrompt: 'What are the main parts of your business?', sides: ['Customers', 'Our team'], icons: ['users', 'briefcase-business'],
    parts: [
      part('Get found', 'compass', 'Hear about us', 'Share our work', 'Someone new hears about us.'),
      part('First visit', 'map-pin', 'Come and try it', 'Welcome them', 'They come in for the first time.'),
      part('Sales', 'shopping-bag', 'Choose and pay', 'Make an offer', 'They find something they want.'),
      part('Service', 'calendar-check', 'Get what they came for', 'Do the work', 'We do what we promised.'),
      part('Come back', 'messages-square', 'Stay in touch', 'Follow up', 'They return and bring a friend.'),
      part('Partners', 'handshake', 'Meet our partners', 'Work together'),
    ],
  },
  system: {
    label: 'System', hint: 'How the pieces of something work together.', namePrompt: 'What is the system called?',
    partsPrompt: 'What are the main pieces of the system?', sides: ['People who use it', 'People who run it'], icons: ['users', 'settings-2'],
    parts: [
      part('Requests', 'mail', 'Ask for something', 'Receive it', 'A request comes in.'),
      part('Planning', 'clipboard-list', 'Agree on a time', 'Decide who does what', 'Someone takes it on.'),
      part('Work', 'workflow', 'See progress', 'Do the steps', 'The work gets done.'),
      part('Review', 'circle-check', 'Check the result', 'Fix what is missing', 'We check it together.'),
      part('Records', 'file-text', 'Look things up', 'Keep them current', 'We write down what we learned.'),
      part('Tools', 'sliders-horizontal', 'Use them', 'Look after them'),
    ],
  },
  product: {
    label: 'Product', hint: 'What it does, who it is for and how it is made.', namePrompt: 'What is the product called?',
    partsPrompt: 'What are the main parts of the product?', sides: ['People who use it', 'People who make it'], icons: ['users', 'pen-tool'],
    parts: [
      part('First look', 'eye', 'Discover it', 'Explain it simply', 'Someone sees it for the first time.'),
      part('Setup', 'key-round', 'Get started', 'Make the first step easy', 'They set it up.'),
      part('Main use', 'sparkles', 'Get the job done', 'Build what matters', 'It does the job they needed.'),
      part('Support', 'messages-square', 'Ask for help', 'Answer and improve', 'We help when they get stuck.'),
      part('What comes next', 'route', 'Suggest ideas', 'Plan the next version', 'Their ideas shape the next version.'),
      part('Price', 'wallet-cards', 'Choose a plan', 'Set a fair price'),
    ],
  },
  project: {
    label: 'Project', hint: 'From the first idea to the finished thing.', namePrompt: 'What is the project called?',
    partsPrompt: 'What are the main stages of the project?', sides: ['Who it is for', 'Who does it'], icons: ['users', 'clipboard-list'],
    parts: [
      part('Goal', 'focus', 'Say what they need', 'Agree on what done means', 'We agree on the goal.'),
      part('Plan', 'calendar-days', 'Give feedback', 'Set dates and tasks', 'We make a plan.'),
      part('Build', 'workflow', 'See early versions', 'Make it', 'We build it in pieces.'),
      part('Launch', 'send', 'Try the finished thing', 'Hand it over', 'It is ready to share.'),
      part('Look back', 'circle-check', 'Say how it went', 'Write down what we learned', 'We learn for next time.'),
      part('Budget', 'wallet-cards', 'Approve costs', 'Track spending'),
    ],
  },
  campaign: {
    label: 'Campaign', hint: 'Who you want to reach and what you want them to do.', namePrompt: 'What is the campaign called?',
    partsPrompt: 'What are the main steps of the campaign?', sides: ['People we reach', 'Our team'], icons: ['users', 'radio'],
    parts: [
      part('Message', 'sparkles', 'Hear one clear idea', 'Decide what to say', 'We choose one clear idea.'),
      part('Channels', 'radio', 'See it where they are', 'Choose where to post', 'They see it somewhere they trust.'),
      part('Invitation', 'mail', 'Get a reason to act', 'Make an offer', 'We invite them to take part.'),
      part('Response', 'mouse-pointer-click', 'Sign up or buy', 'Answer quickly', 'They say yes.'),
      part('Follow up', 'messages-square', 'Stay involved', 'Thank them and invite them back', 'We thank them and keep in touch.'),
      part('Results', 'chart-no-axes-combined', 'Share the word', 'Measure what worked'),
    ],
  },
}
const kinds = KINDS

export const starter = (kind: Kind): Answers =>
  ({ kind, name: '', about: '', sides: [...kinds[kind].sides], parts: kinds[kind].parts.slice(0, 4).map(p => ({ ...p })) })
export const blankPart = (name = ''): Part => part(name, 'circle-dot', '', '')

const clip = (s: string, n: number) => Array.from(s.trim()).slice(0, n).join('')
const tidy = (steps: string[]) => steps.map(s => clip(s, 100)).filter(Boolean).slice(0, MAX_STEPS)

export function buildMap(a: Answers): Mindmap {
  const parts = a.parts.filter(p => p.name.trim()).slice(0, MAX_PARTS)
  const sides = a.sides.map((s, i) => clip(s, 40) || kinds[a.kind].sides[i]) as [string, string]
  const node = (id: string, parent: string | null, label: string, more: Partial<Idea> = {}): Idea =>
    ({ id, parent, label: clip(label, 100), note: '', url: '', ...more })
  const ideas = [node('root', null, a.name.trim() || 'My ' + a.kind, { note: clip(a.about, 3000) })]
  parts.forEach((p, i) => {
    const id = 'p' + (i + 1)
    ideas.push(node(id, 'root', p.name, { note: clip(p.story, 3000), icon: p.icon }))
    for (const [side, label, steps, who] of [['left', p.left, p.leftSteps, sides[0]], ['right', p.right, p.rightSteps, sides[1]]] as const) {
      const key = id + (side === 'left' ? 'L' : 'R')
      ideas.push(node(key, id, label.trim() || who, { side }))
      tidy(steps).forEach((s, j) => ideas.push(node(key + (j + 1), key, s)))
    }
  })
  return readMap({ version: 1, ideas, links: [], guide: { kind: a.kind, sides, ...(a.color ? { color: a.color } : {}) } })
}

/** The answers behind a guided map, or null once it holds something the questions cannot, so that answering them
 *  again can never drop it. */
export function answersOf(doc: Mindmap): Answers | null {
  if (!doc.guide) return null
  const kids = (id: string) => doc.ideas.filter(n => n.parent === id)
  const sideOf = (id: string, side: 'left' | 'right') => kids(id).find(n => n.side === side)
  const { kind, sides, color } = doc.guide
  const a: Answers = {
    kind, name: doc.ideas[0].label, about: doc.ideas[0].note, sides: [...sides], ...(color ? { color } : {}),
    parts: kids('root').map(p => {
      const [l, r] = [sideOf(p.id, 'left'), sideOf(p.id, 'right')]
      return { name: p.label, icon: p.icon ?? 'circle-dot', story: p.note,
        left: l?.label ?? '', leftSteps: l ? kids(l.id).map(n => n.label) : [], right: r?.label ?? '', rightSteps: r ? kids(r.id).map(n => n.label) : [] }
    }),
  }
  const shape = (d: Mindmap) => JSON.stringify(d.ideas.map(n => [n.id, n.parent, n.label, n.note, n.url, n.side ?? '', n.icon ?? '', n.dx ?? 0, n.dy ?? 0]).sort()) + d.links.length
  try { return shape(buildMap(a)) === shape(doc) ? a : null } catch { return null }
}

// ── What the renderer draws ─────────────────────────────────────────────────────────────────────────────────

type Drawn = { id: string; name: string; desc: string; source: ''; children: string[]; links: string[]; vision: false; parent?: string; icon?: string; story?: string; caption?: string; url?: string }
export type StyledMap = {
  name: string; theme: 'dark' | 'light'; icons: [string, string]
  /** A Space's own shades. Left out, the renderer uses Frequency's. */
  colors?: { dark: string[]; light: string[] }
  graph: { nodes: Record<string, Drawn>; rootIds: string[] }
}

/** Five related colors around one brand color: light enough to read on Stage, dark enough to read on Commons. */
export function shades(hex: string): { dark: string[]; light: string[] } {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  const l = (max + min) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const paint = (turn: number, sat: number, light: number) => {
    const hue = (h * 60 + turn + 360) % 360
    const f = (n: number) => {
      const k = (n + hue / 30) % 12
      return Math.round(255 * (light - sat * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0')
    }
    return '#' + f(0) + f(8) + f(4)
  }
  const turns = [0, 24, -24, 48, -48]
  return { dark: turns.map(t => paint(t, Math.min(s, 0.85), 0.78)), light: turns.map(t => paint(t, Math.min(s, 0.8), 0.31)) }
}

/** Null when the map was not made with the questions, or has grown past the five areas these styles can show. */
export function styledMap(doc: Mindmap, theme: 'dark' | 'light' = 'dark'): StyledMap | null {
  if (!doc.guide) return null
  const kids = (id: string) => doc.ideas.filter(n => n.parent === id)
  const areas = kids('root')
  if (!areas.length || areas.length > MAX_PARTS) return null
  const { kind, sides, color } = doc.guide
  const info = kinds[kind]
  const nodes: Record<string, Drawn> = {}
  const names = new Map<string, string>()
  const put = (id: string, n: { label: string; note: string; url: string }, more: Partial<Drawn> = {}) => {
    nodes[id] = { id, name: n.label, desc: n.note, source: '', children: [], links: [], vision: false, ...(n.url ? { url: n.url } : {}), ...more }
  }
  const who = (label: string) => ({ label, note: '', url: '' })
  put('left', who(sides[0])); put('right', who(sides[1]))
  // The center of the Orbit style: the whole map, with its areas around it.
  put('whole', doc.ideas[0])
  function grow(n: Idea, parent: string) {
    const id = 'n-' + n.id
    names.set(n.id, id); put(id, n, { parent }); nodes[parent].children.push(id)
    kids(n.id).forEach(k => grow(k, id))
  }
  const rootIds = areas.map((area, i) => {
    const id = 'a' + (i + 1)
    names.set(area.id, id)
    put(id, area, { icon: area.icon && ICON_NAMES.has(area.icon) ? area.icon : 'circle-dot', story: area.note, children: [id + 'L', id + 'R'] })
    const all = kids(area.id)
    const own = { left: all.find(n => n.side === 'left'), right: all.find(n => n.side === 'right') }
    for (const [side, key, label] of [['left', id + 'L', sides[0]], ['right', id + 'R', sides[1]]] as const) {
      const action = own[side]
      put(key, action ?? who(label), { parent: id, caption: action?.note ?? '' })
      if (action) { names.set(action.id, key); kids(action.id).forEach(k => grow(k, key)) }
    }
    // A branch added by hand belongs to nobody's side yet. Keep it in the picture, with the people who run things.
    all.filter(n => n !== own.left && n !== own.right).forEach(k => grow(k, id + 'R'))
    return id
  })
  nodes.whole.children = [...rootIds]
  for (const l of doc.links) {
    const [from, to] = [names.get(l.from), names.get(l.to)]
    if (from && to) { nodes[from].links.push(to); nodes[to].links.push(from) }
  }
  return { name: doc.ideas[0].label, theme, icons: info.icons, ...(color ? { colors: shades(color) } : {}), graph: { nodes, rootIds } }
}

/** Icons a part can carry. Every name exists in the renderer's icon file. */
export const ICONS: [string, string][] = [
  ['circle-dot', 'Dot'], ['compass', 'Compass'], ['map-pin', 'Place'], ['shopping-bag', 'Shop'], ['calendar-check', 'Booking'], ['calendar-days', 'Calendar'],
  ['messages-square', 'Conversation'], ['mail', 'Mail'], ['handshake', 'Partners'], ['clipboard-list', 'List'], ['workflow', 'Steps'], ['circle-check', 'Done'],
  ['file-text', 'Notes'], ['sliders-horizontal', 'Controls'], ['eye', 'Look'], ['key-round', 'Key'], ['sparkles', 'Sparkle'], ['route', 'Route'],
  ['wallet-cards', 'Money'], ['focus', 'Goal'], ['send', 'Send'], ['radio', 'Broadcast'], ['mouse-pointer-click', 'Click'], ['chart-no-axes-combined', 'Results'],
  ['users', 'People'], ['ticket', 'Ticket'], ['globe', 'Website'], ['trophy', 'Award'],
]
const ICON_NAMES = new Set(ICONS.map(([name]) => name))
