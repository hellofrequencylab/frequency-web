// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The "Start a Chapter" button on a Program Channel.
//
// Proven in a real DOM (jsdom) with the real component: THE REFUSAL IS DATA. A member whose page
// was drawn before the Program was paused presses the button; the action answers `{ refused }`
// and the button shows that line. Nothing is thrown, so a production build cannot swap the line
// for a generic error. No Program closes to new Chapters any more (ADR-2041): pause is the only
// refusal a live page can meet, so there is no closed state to render here.
// FAKED: the server action (its own gates are in app/(main)/channels/actions.test.ts) and the
// router. Not a browser: no real navigation or network.

const io = vi.hoisted(() => ({
  action: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('@/app/(main)/channels/actions', () => ({ startChapterAction: io.action }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: io.push, refresh: io.refresh }) }))

import { StartChapterButton } from './start-chapter-button'
import { NOT_TAKING_CHAPTERS, ProgramRefusal, refusalLine } from '@/lib/programs/refusal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  io.action.mockReset()
  io.push.mockReset()
  io.refresh.mockReset()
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

describe('a refusal comes back as data the button renders', () => {
  it('shows the Program\'s line in an alert, stays on the page and asks the page to draw again', async () => {
    io.action.mockResolvedValue({ refused: NOT_TAKING_CHAPTERS })
    const button = await pressStart()
    expect(io.action).toHaveBeenCalledWith('program-north')
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(NOT_TAKING_CHAPTERS)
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

it('shares the attempt across launch buttons after a lost response, then rotates it for a fresh start', async () => {
  const renderBoth = () => root.render(<>
    <StartChapterButton channelId="north" viewerProfileId="me" />
    <StartChapterButton channelId="north" viewerProfileId="me" />
  </>)
  await act(async () => { renderBoth() })
  io.action.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ refused: NOT_TAKING_CHAPTERS })
    .mockResolvedValue({ circleId: 'c1', slug: 'north' })
  const [hero, empty] = host.querySelectorAll('button')
  await act(async () => { hero.click() })
  await act(async () => { empty.click() })
  const first = io.action.mock.calls[0]
  expect(first).toEqual(['north', { profileId: 'me', key: expect.stringMatching(/^[0-9a-f-]{36}$/i) }])
  expect(io.action.mock.calls[1]).toEqual(first)
  expect(io.push).not.toHaveBeenCalled()
  await act(async () => { hero.click() })
  expect(io.action.mock.calls[2]).toEqual(first)
  expect(io.push).toHaveBeenCalledWith('/circles/north/edit')
  await act(async () => { hero.click() })
  expect(io.action.mock.calls[3][1].key).not.toBe(first[1].key)
})
