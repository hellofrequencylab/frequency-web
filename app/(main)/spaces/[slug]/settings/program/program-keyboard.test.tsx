// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Chapters and Enrollment, worked from the keyboard (round 5).
//
// Round 4 checked these two screens as rendered HTML only. Here the REAL pages and components are
// mounted in a DOM (jsdom) and driven: focus moves with Tab, a control is pressed with Enter or
// Space, the action it posts to is observed, and the page is drawn again the way the action's
// redirect draws it, into the same document, so what happens to focus is what is being tested.
//
// WHAT IS SIMULATED, plainly:
//   - Tab order. jsdom has no Tab key. `tab()` walks the controls a browser would stop at
//     (links, buttons, fields that are not `disabled` and not tabindex -1) in document order.
//   - Activation. jsdom does not turn Enter or Space on a button into a click, or Enter in a text
//     field into a submit. `press()` sends the key events and then does that one default itself.
//   - The server. The actions are fakes that record their arguments and change the fixture the
//     way the real ones do (the real `moveInOrder` decides a move). The real actions, their role
//     checks and the database rules are in program-chapters.test.tsx and test/local-db.
//   - The dialog. `window.confirm` is a stub that answers yes or no.
// Not a browser and not a screen reader: no real focus ring, no speech. Those stay unverified.

type Chapter = { id: string; name: string; slug: string; status: string; city: string | null; memberCount: number; memberCap: number; hostName: string | null; state: 'listed' | 'hidden' | 'waiting'; note: string | null }
const io = vi.hoisted(() => ({
  screen: null as unknown as {
    slug: string; brandName: string; canWrite: boolean; locked: boolean; failed: boolean; programUnread: boolean
    program: { id: string; name: string; isActive: boolean; ownerSpaceId: string } | null
    view: { available: boolean; enrollment: { isOpen: boolean; note: string | null }; chapters: Chapter[] } | null
  },
  /** The query the action's redirect would land on. */
  landed: {} as Record<string, string>,
  calls: [] as { action: string; args: unknown[]; fields: Record<string, string> }[],
}))

vi.mock('next/link', async () => {
  const { createElement } = await import('react')
  return { default: ({ href, children, ...rest }: { href: string; children?: unknown }) => createElement('a', { href, ...rest }, children as never) }
})
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') }, redirect: (to: string) => { throw new Error(`redirect:${to}`) } }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => null, getMyProfileId: async () => null, isPlatformStaff: async () => false }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => { throw new Error('no database in this test') } }))
vi.mock('@/lib/circles/store', () => ({ listCirclesForSpace: async () => [{ id: 'spare', name: 'Spare Circle', status: 'active' }] }))
vi.mock('./program-screen', async (orig) => ({ ...(await orig<object>()), loadProgramScreen: async () => io.screen }))
vi.mock('./chapter-actions', async () => {
  const { moveInOrder } = await import('@/lib/programs/chapter-listings')
  const record = (action: string, args: unknown[]) => {
    const fd = args[args.length - 1] as FormData
    io.calls.push({ action, args: args.slice(0, -1), fields: Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)])) })
  }
  const chapters = () => io.screen.view!.chapters
  return {
    moveChapterAction: async (...a: unknown[]) => {
      record('move', a)
      const ids = chapters().map((c) => c.id)
      const next = moveInOrder(ids, a[2] as string, a[3] as 'up' | 'down')
      const moved = next.some((id, i) => id !== ids[i])
      io.screen.view!.chapters = next.map((id) => chapters().find((c) => c.id === id)!)
      io.landed = moved ? { moved: '1' } : { edge: '1' }
    },
    removeChapterAction: async (...a: unknown[]) => {
      record('remove', a)
      io.screen.view!.chapters = chapters().filter((c) => c.id !== a[2])
      io.landed = { removed: '1' }
    },
    setChapterListedAction: async (...a: unknown[]) => {
      record('list', a)
      chapters().find((c) => c.id === a[2])!.state = a[3] ? 'listed' : 'hidden'
      io.landed = { saved: '1' }
    },
    saveChapterNoteAction: async (...a: unknown[]) => {
      record('note', a)
      chapters().find((c) => c.id === a[2])!.note = String((a[3] as FormData).get('note') ?? '') || null
      io.landed = { saved: '1' }
    },
    setEnrollmentAction: async (...a: unknown[]) => {
      record('enrollment', a)
      io.screen.view!.enrollment = { isOpen: a[2] === true, note: a[2] === true ? null : String((a[3] as FormData).get('note') ?? '') || null }
      io.landed = { saved: '1' }
    },
    addChapterAction: async (...a: unknown[]) => { record('add', a); io.landed = { saved: '1' } },
    startChapterAsTeamAction: async (...a: unknown[]) => { record('start', a) },
  }
})

import ProgramChaptersPage from './chapters/page'
import ProgramEnrollmentPage from './enrollment/page'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const chapter = (n: number, name: string, over: Partial<Chapter> = {}): Chapter => ({
  id: `chapter-${n}`, name, slug: name.toLowerCase().replace(/ /g, '-'), status: 'active', city: null, memberCount: 3, memberCap: 12, hostName: 'Local Member', state: 'listed', note: null, ...over,
})

let host: HTMLDivElement
let root: Root
type Page = typeof ProgramChaptersPage
/** Draw a screen into the document. Called again after an action, it is the redirect coming back. */
async function show(page: Page, query: Record<string, string> = {}) {
  const tree = await page({ params: Promise.resolve({ slug: 'north' }), searchParams: Promise.resolve(query) })
  await act(async () => { root.render(tree) })
}
const nameOf = (el: Element) => el.getAttribute('aria-label') ?? (el instanceof HTMLInputElement || el instanceof HTMLSelectElement ? el.labels?.[0]?.querySelector('.mu-label')?.textContent ?? '' : el.textContent ?? '').trim()
const stops = () =>
  [...host.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea')].filter(
    (el) => !(el as HTMLButtonElement).disabled && el.tabIndex !== -1 && el.getAttribute('type') !== 'hidden',
  )
/** Simulated Tab: on to the next place a browser would stop. */
function tab(): HTMLElement {
  const order = stops()
  const next = order[order.indexOf(document.activeElement as HTMLElement) + 1] ?? order[0]
  next.focus()
  return next
}
/** Tab until the focused control has this name. Fails if the keyboard cannot reach it. */
function tabTo(name: string): HTMLElement {
  for (let i = 0; i <= stops().length; i++) if (nameOf(tab()) === name) return document.activeElement as HTMLElement
  throw new Error(`the keyboard cannot reach "${name}"`)
}
/** Simulated key press on whatever has focus, with the browser's own default for that key. */
async function press(key: 'Enter' | ' ') {
  const el = document.activeElement as HTMLElement
  const carriedOn = el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  el.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
  if (!carriedOn) return
  if (el instanceof HTMLButtonElement && !el.disabled) await act(async () => { el.click() })
  else if (el instanceof HTMLInputElement && key === 'Enter' && el.form) {
    const submit = el.form.querySelector<HTMLButtonElement>('button[type="submit"]')
    await act(async () => { submit?.click() })
  }
}
/** Press, then draw the page the action's redirect lands on. */
async function pressAndLand(key: 'Enter' | ' ', page: Page) {
  io.landed = {}
  await press(key)
  await show(page, io.landed)
}
const order = () => [...host.querySelectorAll('ol > li a[href^="/circles/"]')].map((a) => a.textContent).filter((t) => t && !t.startsWith('Keep'))
const notice = () => host.querySelector<HTMLElement>('[role="status"], [role="alert"]')
const last = () => io.calls[io.calls.length - 1]

beforeEach(() => {
  io.calls = []
  io.landed = {}
  io.screen = {
    slug: 'north', brandName: 'Sample Studio North', canWrite: true, locked: false, failed: false, programUnread: false,
    program: { id: 'program-north', name: 'North Method', isActive: true, ownerSpaceId: 'space-north' },
    view: { available: true, enrollment: { isOpen: true, note: null }, chapters: [chapter(1, 'Chapter One'), chapter(2, 'Chapter Two'), chapter(3, 'Chapter Three')] },
  }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

describe('Chapters: reorder from the keyboard', () => {
  it('every control is a stop on the way through, in reading order, with a name', async () => {
    await show(ProgramChaptersPage)
    const names = stops().map(nameOf)
    const from = names.indexOf('Move Chapter One up')
    expect(names.slice(from, from + 6)).toEqual([
      'Move Chapter One up', 'Move Chapter One down', 'Hide Chapter One from your Program', 'A line about Chapter One', 'Save line', 'Remove',
    ])
    expect(names).toEqual(expect.arrayContaining(['Program', 'Program settings', 'Enrollment', 'Start a Chapter', 'Add one of your Circles', 'Add as a Chapter', 'Move Chapter Three down']))
    expect(names.every((n) => n.length > 0)).toBe(true)
  })

  it('moves a Chapter up with Enter, keeps focus on the button that was pressed, and says the order was saved', async () => {
    await show(ProgramChaptersPage)
    const button = tabTo('Move Chapter Two up')
    await pressAndLand('Enter', ProgramChaptersPage)
    expect(last()).toMatchObject({ action: 'move', args: ['north', 'program-north', 'chapter-2', 'up'] })
    expect(order()).toEqual(['Chapter Two', 'Chapter One', 'Chapter Three'])
    expect(document.activeElement).toBe(button) // the same control, not the top of the page
    expect(nameOf(document.activeElement!)).toBe('Move Chapter Two up')
    expect(notice()?.getAttribute('role')).toBe('status')
    expect(notice()?.textContent).toBe('Order saved.')
  })

  it('a Chapter moved to the top leaves its button reachable and marked unavailable, not dead', async () => {
    await show(ProgramChaptersPage)
    const button = tabTo('Move Chapter Two up') as HTMLButtonElement
    await pressAndLand(' ', ProgramChaptersPage)
    // Now first: the button under the manager's finger is the edge button.
    expect(document.activeElement).toBe(button)
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(button.disabled).toBe(false) // a `disabled` button would have dropped out of the tab order
    expect(stops()).toContain(button)
    // Pressing it again is answered, and nothing moves.
    await pressAndLand(' ', ProgramChaptersPage)
    expect(io.calls).toHaveLength(2)
    expect(order()).toEqual(['Chapter Two', 'Chapter One', 'Chapter Three'])
    expect(notice()?.textContent).toBe('That Chapter is already at that end of your list. Nothing was changed.')
    expect(document.activeElement).toBe(button)
    // And the keyboard carries on from there: the next stop is the way back down.
    expect(nameOf(tab())).toBe('Move Chapter Two down')
    await pressAndLand('Enter', ProgramChaptersPage)
    expect(order()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
    expect(nameOf(document.activeElement!)).toBe('Move Chapter Two down')
  })

  it('announces what cannot be done: the ends of the list are marked unavailable, and nothing is silently skipped', async () => {
    await show(ProgramChaptersPage)
    const marked = [...host.querySelectorAll('button[aria-disabled="true"]')].map(nameOf)
    expect(marked).toEqual(['Move Chapter One up', 'Move Chapter Three down'])
    expect(host.querySelectorAll('button:disabled')).toHaveLength(0)
    for (const name of ['Move Chapter One down', 'Move Chapter Two up', 'Move Chapter Two down', 'Move Chapter Three up']) {
      expect(host.querySelector(`button[aria-label="${name}"]`)?.hasAttribute('aria-disabled')).toBe(false)
    }
  })

  it('hides and lists a Chapter from the keyboard, and the button says which it will do', async () => {
    await show(ProgramChaptersPage)
    tabTo('Hide Chapter Two from your Program')
    await pressAndLand('Enter', ProgramChaptersPage)
    expect(last()).toMatchObject({ action: 'list', args: ['north', 'program-north', 'chapter-2', false, 'chapters'] })
    expect(nameOf(document.activeElement!)).toBe('List Chapter Two on your Program')
    expect(notice()?.textContent).toBe('Saved.')
  })

  it('saves the line about a Chapter with Enter in the field', async () => {
    await show(ProgramChaptersPage)
    const field = tabTo('A line about Chapter Two') as HTMLInputElement
    expect(field.maxLength).toBe(160)
    field.value = 'Meets on invented Tuesdays'
    await pressAndLand('Enter', ProgramChaptersPage)
    expect(last()).toMatchObject({ action: 'note', args: ['north', 'program-north', 'chapter-2'], fields: { note: 'Meets on invented Tuesdays' } })
  })
})

describe('Chapters: the Remove dialog', () => {
  it('answering no returns focus to Remove and removes nothing', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await show(ProgramChaptersPage)
    tabTo('Move Chapter Two down')
    for (let i = 0; i < 4; i++) tab() // Hide, the line, Save line, Remove
    const remove = document.activeElement as HTMLButtonElement
    expect(nameOf(remove)).toBe('Remove')
    await press('Enter')
    expect(confirm).toHaveBeenCalledWith('Remove Chapter Two from your Program? The Circle keeps its host, members and events. It just stops being a Chapter.')
    expect(io.calls).toHaveLength(0)
    expect(document.activeElement).toBe(remove)
    expect(remove.hasAttribute('aria-busy')).toBe(false)
    expect(order()).toEqual(['Chapter One', 'Chapter Two', 'Chapter Three'])
  })

  it('answering yes removes it once, marks the button busy, and a second press does not ask or remove again', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await show(ProgramChaptersPage)
    tabTo('Move Chapter Two down')
    for (let i = 0; i < 4; i++) tab()
    const remove = document.activeElement as HTMLButtonElement
    await press('Enter')
    expect(last()).toMatchObject({ action: 'remove', args: ['north', 'program-north', 'chapter-2'] })
    expect(remove.getAttribute('aria-busy')).toBe('true')
    await press('Enter')
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(io.calls).toHaveLength(1)
  })

  it('once the Chapter is gone, focus lands on the notice that says so, not at the top of the page', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    await show(ProgramChaptersPage)
    tabTo('Move Chapter Two down')
    for (let i = 0; i < 4; i++) tab()
    await pressAndLand('Enter', ProgramChaptersPage)
    expect(order()).toEqual(['Chapter One', 'Chapter Three'])
    expect(document.activeElement).toBe(notice())
    expect(notice()?.textContent).toBe('Removed from your Program. The Circle keeps its host, members and events.')
    // The notice is a place to carry on from, not a stop of its own.
    expect(notice()?.tabIndex).toBe(-1)
  })
})

describe('Chapters: states with nothing to press', () => {
  it('a paused Program explains itself where Start a Chapter was, with a link and no button', async () => {
    io.screen.program!.isActive = false
    await show(ProgramChaptersPage)
    expect(stops().map(nameOf)).not.toContain('Start a Chapter')
    expect(host.textContent).toContain('Your Program is paused, so no new Chapters can start.')
    expect([...host.querySelectorAll('a')].some((a) => a.textContent === 'Program settings' && a.getAttribute('href') === '/spaces/north/settings/program')).toBe(true)
  })

  it('read only: the list is there, with links, and no button or field to land on', async () => {
    io.screen.canWrite = false
    io.screen.view!.chapters[0].note = 'An invented line'
    await show(ProgramChaptersPage)
    expect(host.querySelectorAll('button, input, select')).toHaveLength(0)
    expect(host.textContent).toContain('An invented line')
    expect(stops().every((el) => el.tagName === 'A')).toBe(true)
  })

  it('a refusal is an alert, and takes focus only when nothing else has it', async () => {
    await show(ProgramChaptersPage, { error: 'denied' })
    expect(notice()?.getAttribute('role')).toBe('alert')
    expect(document.activeElement).toBe(notice())
    const button = tabTo('Move Chapter Two up')
    await show(ProgramChaptersPage, { error: 'failed' })
    expect(notice()?.textContent).toBe('That did not go through, and nothing was changed. Try again in a moment.')
    expect(document.activeElement).toBe(button)
  })
})

describe('Enrollment: open and close from the keyboard', () => {
  it('closes with a line typed in the labelled field and Enter, then says so and leaves Open enrollment one stop away', async () => {
    await show(ProgramEnrollmentPage)
    const field = tabTo('What members read when it is closed') as HTMLInputElement
    expect(field.maxLength).toBe(200)
    field.value = 'We open to new Chapters again in the spring.'
    await pressAndLand('Enter', ProgramEnrollmentPage)
    expect(last()).toMatchObject({ action: 'enrollment', args: ['north', 'program-north', false], fields: { note: 'We open to new Chapters again in the spring.' } })
    expect(host.textContent).toContain('Closed')
    expect(host.textContent).toContain('Members read: We open to new Chapters again in the spring.')
    // The field the manager was in is gone with the form, so focus is caught by the notice.
    expect(document.activeElement).toBe(notice())
    expect(notice()?.textContent).toBe('Saved.')
    expect(nameOf(tabTo('Open enrollment'))).toBe('Open enrollment')
    await pressAndLand(' ', ProgramEnrollmentPage)
    expect(last()).toMatchObject({ action: 'enrollment', args: ['north', 'program-north', true] })
    expect(stops().map(nameOf)).toContain('Close enrollment')
  })

  it('the Close enrollment button itself works with Space', async () => {
    await show(ProgramEnrollmentPage)
    tabTo('Close enrollment')
    await pressAndLand(' ', ProgramEnrollmentPage)
    expect(last()).toMatchObject({ action: 'enrollment', args: ['north', 'program-north', false], fields: { note: '' } })
  })

  it('decides on a waiting Chapter: both choices are named for the Chapter and reachable', async () => {
    io.screen.view!.enrollment = { isOpen: false, note: null }
    io.screen.view!.chapters.push(chapter(4, 'Chapter Four', { state: 'waiting' }))
    await show(ProgramEnrollmentPage)
    expect(stops().map(nameOf)).toEqual(expect.arrayContaining(['List Chapter Four on your Program', 'Keep Chapter Four off your Program']))
    tabTo('List Chapter Four on your Program')
    await pressAndLand('Enter', ProgramEnrollmentPage)
    expect(last()).toMatchObject({ action: 'list', args: ['north', 'program-north', 'chapter-4', true, 'enrollment'] })
    expect(host.textContent).toContain('Nothing is waiting.')
    expect(document.activeElement).toBe(notice())
  })

  it('read only and not switched on: status is announced and there is nothing to press', async () => {
    io.screen.view!.available = false
    await show(ProgramEnrollmentPage)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('not switched on for this space yet')
    expect(host.querySelectorAll('button, input')).toHaveLength(0)
    const table = host.querySelector('table')!
    expect(table.querySelector('caption')?.textContent).toBe('Members in each listed Chapter')
    expect(table.querySelectorAll('th[scope="col"]')).toHaveLength(3)
    expect(table.querySelectorAll('th[scope="row"]')).toHaveLength(3)
  })
})
