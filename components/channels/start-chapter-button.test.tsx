// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The Channel page while a Program is closed to new Chapters (round 5).
//
// Two things are proven here, both in a real DOM (jsdom) with the real components:
//   1. THE CLOSED STATE. The page's own read of the enrollment (the real readProgramEnrollment,
//      over a faked service-role client) decides between the "Start a Chapter" button and the
//      Program's line. Closed shows the line and no button.
//   2. THE REFUSAL IS DATA. A member whose page was drawn before the Program closed presses the
//      button; the action answers `{ refused }` and the button shows that line. Nothing is thrown,
//      so a production build cannot swap the line for a generic error.
// FAKED: the server action (its own gates are in app/(main)/channels/actions.test.ts), the
// router, and the database row. Not a browser: no real navigation or network.

const io = vi.hoisted(() => ({
  action: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  enrollmentRow: null as { is_open: boolean; note: string | null } | null,
  enrollmentError: false,
}))
vi.mock('@/app/(main)/channels/actions', () => ({ startChapterAction: io.action }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: io.push, refresh: io.refresh }) }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => (io.enrollmentError ? { data: null, error: { message: 'relation does not exist' } } : { data: io.enrollmentRow, error: null }) }) }),
    }),
  }),
}))

import { ChaptersClosedLine, StartChapterButton } from './start-chapter-button'
import { readProgramEnrollment } from '@/lib/programs/chapter-listings'
import { NOT_TAKING_CHAPTERS, ProgramRefusal, closedToNewChaptersLine, refusalLine } from '@/lib/programs/refusal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** What the Channel page renders where the button goes, from its own enrollment read. */
async function pageSlot() {
  const line = closedToNewChaptersLine(await readProgramEnrollment('program-north'))
  const host = document.createElement('div')
  host.innerHTML = renderToStaticMarkup(line ? <ChaptersClosedLine line={line} /> : <StartChapterButton channelId="program-north" />)
  return host
}

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  io.action.mockReset()
  io.push.mockReset()
  io.refresh.mockReset()
  io.enrollmentRow = null
  io.enrollmentError = false
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

async function pressStart() {
  await act(async () => { root.render(<StartChapterButton channelId="program-north" />) })
  const button = host.querySelector('button') as HTMLButtonElement
  await act(async () => { button.click() })
  return button
}

describe('the closed state on the Channel page', () => {
  it('closed with a line: the Program\'s own line, and no Start a Chapter button', async () => {
    io.enrollmentRow = { is_open: false, note: 'We open to new Chapters again in the spring.' }
    const slot = await pageSlot()
    expect(slot.querySelector('button')).toBeNull()
    expect(slot.querySelector('[data-chapters-closed]')?.textContent).toBe('We open to new Chapters again in the spring.')
  })

  it('closed with no line: the standard line, and no button', async () => {
    io.enrollmentRow = { is_open: false, note: null }
    const slot = await pageSlot()
    expect(slot.querySelector('button')).toBeNull()
    expect(slot.textContent).toBe(NOT_TAKING_CHAPTERS)
  })

  it('open, no decision on file, or a read that cannot be made: the button, as before', async () => {
    for (const set of [() => { io.enrollmentRow = { is_open: true, note: 'old line' } }, () => { io.enrollmentRow = null }, () => { io.enrollmentError = true }]) {
      set()
      const slot = await pageSlot()
      expect(slot.querySelector('button')?.textContent).toBe('Start a Chapter')
      expect(slot.querySelector('[data-chapters-closed]')).toBeNull()
    }
  })

  it('the closed line is the same line the server refuses with', () => {
    expect(closedToNewChaptersLine({ enrollment: { isOpen: false, note: '   ' } })).toBe(NOT_TAKING_CHAPTERS)
    expect(closedToNewChaptersLine(null)).toBeNull()
  })
})

describe('a refusal comes back as data the button renders', () => {
  it('shows the Program\'s line in an alert, stays on the page and asks the page to draw again', async () => {
    io.action.mockResolvedValue({ refused: 'We open to new Chapters again in the spring.' })
    const button = await pressStart()
    expect(io.action).toHaveBeenCalledWith('program-north')
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('We open to new Chapters again in the spring.')
    expect(io.push).not.toHaveBeenCalled()
    expect(io.refresh).toHaveBeenCalledTimes(1)
    expect(button.disabled).toBe(false)
  })

  it('a started Chapter goes to its draft and shows no alert', async () => {
    io.action.mockResolvedValue({ circleId: 'c1', slug: 'north-chapter' })
    await pressStart()
    expect(io.push).toHaveBeenCalledWith('/circles/north-chapter/edit')
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })

  it('a failure that is not a refusal still reads as an error, and the button can be pressed again', async () => {
    io.action.mockRejectedValueOnce(new Error('Could not start your Chapter. Try again.'))
    const button = await pressStart()
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Could not start your Chapter. Try again.')
    io.action.mockResolvedValue({ circleId: 'c1', slug: 'north-chapter' })
    await act(async () => { button.click() })
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(io.push).toHaveBeenCalledWith('/circles/north-chapter/edit')
  })

  it('the button works from the keyboard: it is a real button with a name, focusable, and not disabled at rest', async () => {
    await act(async () => { root.render(<StartChapterButton channelId="program-north" />) })
    const button = host.querySelector('button') as HTMLButtonElement
    button.focus()
    expect(document.activeElement).toBe(button)
    expect(button.type).toBe('button')
    expect(button.textContent).toBe('Start a Chapter')
    expect(button.disabled).toBe(false)
  })
})

describe('what counts as a refusal', () => {
  it('only a ProgramRefusal carries a line; any other error does not', () => {
    expect(refusalLine(new ProgramRefusal('Closed for now.'))).toBe('Closed for now.')
    expect(refusalLine(new Error('duplicate key value violates unique constraint'))).toBeNull()
    expect(refusalLine({ programRefusal: true, message: '' })).toBeNull()
    expect(refusalLine('Closed')).toBeNull()
    expect(refusalLine(null)).toBeNull()
  })
})
