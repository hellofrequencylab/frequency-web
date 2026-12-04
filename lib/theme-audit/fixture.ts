// Real-content fixture for the theme audit (LIVE-1850, docs/THEME-COHESION.md). Default props hide blocks: many
// ship with empty arrays and blank strings, so a block can render almost nothing and look fine. This fills every
// empty field from the field schema with the sort of copy and images a Space owner would paste in, so the audit
// sees the block's real markup. Pure and deterministic: the same schema gives the same props.

type Field = {
  type?: string
  options?: Array<{ value: unknown }>
  arrayFields?: Record<string, Field>
  objectFields?: Record<string, Field>
  min?: number
}
type Component = { fields?: Record<string, Field>; defaultProps?: Record<string, unknown> }

// A neutral inline image keeps the render offline. It uses currentColor-free grey so it cannot mask a theme defect.
const IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="lightgray"/><circle cx="600" cy="400" r="180" fill="gray"/></svg>',
)}`

const WORDS = ['Gather', 'Breathe', 'Move', 'Rest', 'Share', 'Return']

function textFor(key: string, n: number): string {
  const k = key.toLowerCase()
  if (/href|url|link|cta.*(url|link)/.test(k)) return '/'
  if (/image|photo|src|cover|poster|avatar|logo|thumb|icon/.test(k)) return IMAGE
  if (/email/.test(k)) return 'hello@example.com'
  if (/price|amount|cost/.test(k)) return '$40'
  if (/date|when/.test(k)) return 'Saturday 14 March'
  if (/time/.test(k)) return '6:30 pm'
  if (/eyebrow|kicker|label|tag|badge|stat/.test(k)) return WORDS[n % WORDS.length]
  if (/title|heading|headline|name|question|quote/.test(k)) return `${WORDS[n % WORDS.length]} with the people who show up`
  if (/button|cta|action/.test(k)) return 'Join the next gathering'
  if (/body|text|description|copy|answer|sub|lead|intro|caption|note|bio|detail/.test(k)) {
    return 'We meet every second Saturday in the old hall. Bring a mat, a friend, or nothing at all. Tea is on.'
  }
  return `${WORDS[n % WORDS.length]} together`
}

function isEmpty(v: unknown): boolean {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
}

function fill(key: string, field: Field, current: unknown, n: number): unknown {
  switch (field.type) {
    case 'text':
    case 'textarea':
      return isEmpty(current) ? textFor(key, n) : current
    case 'number':
      return isEmpty(current) ? (field.min ?? 3) : current
    case 'select':
    case 'radio':
      return isEmpty(current) ? field.options?.[0]?.value : current
    case 'object': {
      const base = (current && typeof current === 'object' ? current : {}) as Record<string, unknown>
      return fillAll(field.objectFields ?? {}, base, n)
    }
    case 'array': {
      const rows = Array.isArray(current) && current.length ? (current as Record<string, unknown>[]) : [{}, {}, {}]
      return rows.map((row, i) => fillAll(field.arrayFields ?? {}, row ?? {}, n + i))
    }
    case 'custom':
      // Custom fields are image pickers or editor widgets. Only the image ones hold content the page can show.
      return isEmpty(current) && /image|photo|src|cover|poster|logo|avatar/i.test(key) ? IMAGE : current
    default:
      return current
  }
}

function fillAll(fields: Record<string, Field>, base: Record<string, unknown>, n: number): Record<string, unknown> {
  const out = { ...base }
  for (const [key, field] of Object.entries(fields)) {
    const next = fill(key, field, out[key], n)
    if (next !== undefined) out[key] = next
  }
  return out
}

/** Props for one block: its defaults, with every empty field filled from the schema. */
export function realContentProps(component: Component, id: string): Record<string, unknown> {
  return { ...fillAll(component.fields ?? {}, { ...(component.defaultProps ?? {}) }, 0), id }
}

/** Live rows for the blocks that draw the Space's own events, circles and journeys (LIVE-3098). With none, those blocks draw
 *  an empty state or nothing, and the audit could not tell a theme that hides them from one that never styled them. Dated a
 *  year ahead so every "upcoming" filter keeps them. */
export function auditLive(now = new Date()) {
  const y = now.getUTCFullYear() + 1
  const at = (m: number, d: number, h: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00Z`
  const events = [
    ['Morning breath circle', 'Twenty minutes of slow breathing, then tea.', 2, 3, 8],
    ['New moon gathering', 'Set one intention with a small group.', 2, 9, 19],
    ['Open studio night', 'Bring a friend and try anything once.', 2, 14, 18],
    ['Walk and talk', 'An easy hour along the water.', 2, 21, 9],
    ['Full moon sound bath', 'Lie down, listen, rest.', 3, 3, 19],
    ['Spring kickoff', 'Meet everyone and see what is coming.', 3, 20, 17],
  ].map(([title, description, m, d, h], i) => ({ id: `e${i}`, slug: `event-${i}`, title: String(title), description: String(description), startsAt: at(Number(m), Number(d), Number(h)), endsAt: at(Number(m), Number(d), Number(h) + 1), location: 'The Studio, Main Street', recurring: i === 0 }))
  const circles = ['Tuesday breathers', 'Sunrise walkers', 'Makers circle', 'New parents'].map((name, i) => ({
    id: `c${i}`, slug: `circle-${i}`, name, about: 'A small group that meets every week. Come once and see.', memberCount: 6 + i, memberCap: 12, status: 'open',
    imageUrl: IMAGE, neighborhood: 'Downtown', meets: 'Tuesdays, 6:00 PM', host: 'Maya', hostAvatar: null,
  }))
  const journeys = ['Thirty days of rest', 'Find your rhythm'].map((title, i) => ({
    id: `j${i}`, slug: `journey-${i}`, title, summary: 'A gentle path in a few short steps a day.', coverImage: IMAGE,
    phases: [{ title: 'Begin', steps: ['Arrive', 'Notice'], body: 'Start small.' }, { title: 'Settle', steps: ['Practice', 'Rest'] }],
  }))
  return { events, circles, journeys }
}
