// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-4628: a refused answer says why, and never lights the button or tells the parent it landed.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const answer = vi.hoisted(() => vi.fn(async (): Promise<unknown> => ({ data: undefined })))
vi.mock('@/app/(main)/events/actions', () => ({ setRsvpStatus: answer, setRsvpPlusOnes: vi.fn() }))
vi.mock('@/app/(main)/events/[slug]/social-actions', () => ({ setEventRsvpDepth: vi.fn() }))
vi.mock('@/app/(main)/events/[slug]/manage/questionnaire-actions', () => ({ loadGuestQuestionnaire: vi.fn(async () => null), saveGuestAnswer: vi.fn() }))
import { RsvpControls } from './rsvp-controls'

let root: Root | null = null
afterEach(() => {
  act(() => root?.unmount())
  document.body.innerHTML = ''
})

async function pressGoing(onRecorded: (n: unknown) => void) {
  const box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root!.render(<RsvpControls eventId="e" slug="e" status={null} plusOnes={0} isFull={false} onRecorded={onRecorded} />))
  const going = [...box.querySelectorAll('button')].find((b) => b.textContent === 'Going')!
  await act(async () => going.click())
  return { alert: box.querySelector('[role="alert"]')?.textContent ?? null, lit: going.getAttribute('aria-pressed') }
}

describe('RsvpControls on a refused answer', () => {
  it('shows the reason the server gave and stays unlit', async () => {
    const recorded = vi.fn()
    answer.mockResolvedValueOnce({ error: 'This event is over.' })
    expect(await pressGoing(recorded)).toEqual({ alert: 'This event is over.', lit: 'false' })
    expect(recorded).not.toHaveBeenCalled()
  })
  it('says so when no answer came back at all', async () => {
    answer.mockRejectedValueOnce(new Error('offline'))
    expect((await pressGoing(vi.fn())).alert).toMatch(/could not save/)
  })
  it('reports a saved answer and shows no error', async () => {
    const recorded = vi.fn()
    expect((await pressGoing(recorded)).alert).toBeNull()
    expect(recorded).toHaveBeenCalledWith({ status: 'going' })
  })
})

describe('RsvpControls before an answer', () => {
  it('paints Maybe the same as the other two until it is chosen', () => {
    const box = document.body.appendChild(document.createElement('div'))
    root = createRoot(box)
    const look = (name: string) => [...box.querySelectorAll('button')].find((b) => b.textContent?.startsWith(name))!.className
    act(() => root!.render(<RsvpControls eventId="e" slug="e" status={null} plusOnes={0} isFull={false} />))
    expect(look('Maybe')).toBe(look('Going'))
    expect(look('Maybe')).toBe(look('Can'))
  })
})
