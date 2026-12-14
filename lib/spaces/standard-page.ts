// THE STANDARD SPACE PAGE (LIVE-3133, owner 2026-12-07: "make it the same blocks as the Daniel Tyack space"). A new
// Space's page is born in the same shape as the danieltyack Space page: who it is for, how it works, sessions and
// booking, the story beside a photo, highlights, membership, questions, a contact form, a closing call to book, then
// contact details beside the business presence. The authored blocks carry sample words written for any Space, each
// one telling the owner what to say there, so the page is never blank and nothing on it claims a fact about them.
// The data blocks (offerings, booking, memberships, faq, contact, business) read the Space's own records. PURE.

type Cell = { type: string; content?: Record<string, unknown>; style?: Record<string, unknown> }
type Row = { id: string; columns: 1 | 2; cells: Cell[][]; title?: string; headerOn?: boolean }

const one = (id: string, cell: Cell): Row => ({ id, columns: 1, cells: [[cell]] })

// The sample words a new Space's page is born with (LIVE-3133). Named so the visitor render can tell a block the
// owner never touched from one they wrote (SCAN-1618, withoutStarterPrompts below).
const WHO_PROMPT_TAIL = 'Edit this block to make it yours.'
const STEP_SAMPLES = ['What happens first when someone comes to you.', 'What you do together, in plain words.', 'What people take home from their time with you.']
const STORY_PROMPT = 'Tell the story of how this started and why it matters to you. Add a photo of you or your work beside it.'
const NUMBER_SAMPLES = ['something worth counting', 'of doing this work', 'or groups, however you work']
const CLOSING_PROMPT = 'One clear next step. Invite people to get in touch with you.'

/** The standard page for a Space named `name` at `/spaces/<slug>`, as a node document (rows of typed cells). */
export function standardPageDocument(name: string, slug: string): { rows: Row[] } {
  const who = (name || 'this Space').trim()
  return {
    rows: [
      one('r0', { type: 'editorial', content: { eyebrow: 'Who this is for', title: 'This might be *you*', body: `Say who ${who} is for and what they are carrying when they find you. A few honest lines in your own words are enough.<br><br>${WHO_PROMPT_TAIL}` } }),
      one('r1', { type: 'cardGrid', content: { eyebrow: 'How it works', title: 'Three *simple* steps', cards: [
        { icon: '01', title: 'We start', text: STEP_SAMPLES[0] },
        { icon: '02', title: 'We go deeper', text: STEP_SAMPLES[1] },
        { icon: '03', title: 'They leave with', text: STEP_SAMPLES[2] },
      ] } }),
      { id: 'r2', columns: 1, cells: [[
        { type: 'offerings', content: { eyebrow: 'Work with me', title: 'Sessions', ctaLabel: 'Book this session' } },
        { type: 'booking', style: { background: false } },
      ]] },
      one('r3', { type: 'zigzag', style: { mt: 'lg', mb: 'lg' }, content: { eyebrow: 'Our story', title: `How ${who} *began*`, body: STORY_PROMPT, aspect: 'vertical' } }),
      one('r4', { type: 'features', style: { mt: 'sm', mb: 'lg' }, content: { layout: 'cards', items: [
        { icon: '', title: 'Your number', text: NUMBER_SAMPLES[0] },
        { icon: '', title: 'Your years', text: NUMBER_SAMPLES[1] },
        { icon: '', title: '1:1', text: NUMBER_SAMPLES[2] },
      ] } }),
      one('r5', { type: 'memberships', content: { eyebrow: 'On Frequency', title: 'Find us *locally*', body: `${who} lives on Frequency. Follow it to hear when new times open, join a membership, and meet the people around it.`, ctaLabel: 'Join', note: 'Join opens secure checkout. You can cancel any time.' } }),
      one('r6', { type: 'faq', content: { eyebrow: 'Questions', title: 'Good to *know*' } }),
      one('r7', { type: 'contactForm', content: { eyebrow: 'Get in touch', title: 'Send a message', body: 'Not sure where to start? Tell us a little about what you are looking for and we will write back.', messageLabel: "What's bringing you here?", submitLabel: 'Send message', successMessage: 'Thank you. Your message is in, and we will reply soon.', optInLabel: 'Email me now and then when something new opens' } }),
      // A new Space takes no bookings yet, and its Book page then shows only "No membership tiers yet", so the closing call
      // opens Contact, which always answers (LIVE-3342). The owner points it at Book once they take bookings.
      one('r8', { type: 'accentBeat', content: { title: 'When you are *ready*', body: CLOSING_PROMPT, buttonLabel: 'Get in touch', buttonUrl: `/spaces/${slug}/contact` } }),
      { id: 'r9', columns: 2, title: 'Contact and details', headerOn: true, cells: [
        [{ type: 'contact', style: { background: false }, content: { eyebrow: 'Contact and hours' } }],
        [{ type: 'business', style: { background: false }, content: { eyebrow: 'Find us online' } }],
      ] },
    ],
  }
}

/** The owner's own line in the page's first words (LIVE-3342). A Space born from the builder already has a tagline (the
 *  one sentence they wrote about what they offer); the opening block says it instead of telling them what to write, so a
 *  stranger's first read of the page is theirs. Works on the stored node document (rows of cells of nodes), leaves every
 *  other block alone, and returns the layout untouched when there is no line or no opening text block. PURE. */
export function withOwnerWords<T>(layout: T, name: string, line: string | null | undefined): T {
  const words = (line ?? '').replace(/\s+/g, ' ').trim()
  if (!words || !layout || typeof layout !== 'object') return layout
  const rows = (layout as { rows?: unknown }).rows
  if (!Array.isArray(rows) || rows.length === 0) return layout
  const first = rows[0] as { cells?: unknown }
  const cell = Array.isArray(first?.cells) && Array.isArray(first.cells[0]) ? (first.cells[0] as unknown[])[0] : null
  if (!cell || typeof cell !== 'object' || (cell as { type?: unknown }).type !== 'editorial') return layout
  const who = (name || 'this Space').trim()
  const node = cell as { content?: Record<string, unknown> }
  const filled = { ...node, content: { ...(node.content ?? {}), eyebrow: 'What we offer', title: `Welcome to *${who}*`, body: words } }
  const cells = [[filled, ...(first.cells as unknown[][])[0]!.slice(1)], ...(first.cells as unknown[][]).slice(1)]
  return { ...(layout as object), rows: [{ ...first, cells }, ...rows.slice(1)] } as T
}

/** The host in the story block (LIVE-3347). The builder asks who runs the place; the page's story block, which already
 *  sits beside a photo of them, introduces that person by name ("Meet Ana Ruiz") instead of a generic "Our story". Leaves
 *  every other block and the story's own words alone, and returns the layout untouched when there is no name or no story
 *  block. PURE. */
export function withHostName<T>(layout: T, host: string | null | undefined): T {
  const name = (host ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!name || !layout || typeof layout !== 'object') return layout
  const rows = (layout as { rows?: unknown }).rows
  if (!Array.isArray(rows)) return layout
  let done = false
  const next = rows.map((row) => {
    const r = row as { cells?: unknown }
    if (done || !Array.isArray(r?.cells)) return row
    const cells = (r.cells as unknown[]).map((cell) => {
      if (done || !Array.isArray(cell)) return cell
      return (cell as unknown[]).map((node) => {
        const n = node as { type?: unknown; content?: Record<string, unknown> }
        if (done || !n || typeof n !== 'object' || n.type !== 'zigzag') return node
        done = true
        return { ...n, content: { ...(n.content ?? {}), eyebrow: `Meet ${name}` } }
      })
    })
    return done ? { ...r, cells } : row
  })
  return done ? ({ ...(layout as object), rows: next } as T) : layout
}

type PromptNode = { type?: unknown; content?: Record<string, unknown> }

const texts = (list: unknown, key: string): string[] =>
  Array.isArray(list) ? list.map((x) => (x && typeof x === 'object' ? String((x as Record<string, unknown>)[key] ?? '') : '')) : []
const same = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t.trim() === b[i])

/** True when a block still holds the standard page's sample words, untouched by the owner (SCAN-1618). */
export function isUntouchedStarterPrompt(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false
  const n = node as PromptNode
  const c = n.content ?? {}
  const body = typeof c.body === 'string' ? c.body.trim() : ''
  switch (n.type) {
    case 'editorial': return body.endsWith(WHO_PROMPT_TAIL)
    case 'cardGrid': return same(texts(c.cards, 'text'), STEP_SAMPLES)
    case 'zigzag': return body === STORY_PROMPT
    case 'features': return same(texts(c.items, 'text'), NUMBER_SAMPLES)
    case 'accentBeat': return body === CLOSING_PROMPT
    default: return false
  }
}

/** The stored page layout as a VISITOR should see it (owner ruling 2026-12-14, SCAN-1618): blocks still holding the
 *  standard page's instructions to the owner ("Edit this block to make it yours", "Your number: something worth
 *  counting") are left out, and a row left with nothing in it goes too. The owner's editor and preview read the stored
 *  layout, so they still show every block to fill in. Returns the layout untouched when nothing matches or when
 *  removing would leave no rows at all. PURE. */
export function withoutStarterPrompts<T>(layout: T): T {
  if (!layout || typeof layout !== 'object') return layout
  const rows = (layout as { rows?: unknown }).rows
  if (!Array.isArray(rows)) return layout
  let changed = false
  const kept: unknown[] = []
  for (const row of rows) {
    const cells = (row as { cells?: unknown })?.cells
    if (!Array.isArray(cells)) { kept.push(row); continue }
    const nextCells = cells.map((cell) => {
      if (!Array.isArray(cell)) return cell
      const left = cell.filter((node) => !isUntouchedStarterPrompt(node))
      if (left.length !== cell.length) changed = true
      return left
    })
    if (nextCells.every((cell) => Array.isArray(cell) && cell.length === 0)) continue
    kept.push({ ...(row as object), cells: nextCells })
  }
  if (!changed || kept.length === 0) return layout
  return { ...(layout as object), rows: kept } as T
}
