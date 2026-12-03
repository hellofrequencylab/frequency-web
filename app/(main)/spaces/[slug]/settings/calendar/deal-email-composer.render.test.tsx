// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-2752: a Deal project's drawer drafts an email to the person on the deal. Vera fills the words; a
// person presses Send. Nothing is sent before that press.

const mocks = vi.hoisted(() => ({
  load: vi.fn(async (): Promise<{ data: { email: string; name: string; draft: { subject: string; body: string } | null } }> => ({ data: { email: 'evelyn@revereimagery.com', name: 'Evelyn', draft: null } })),
  draft: vi.fn(async () => ({ data: { subject: 'Coffee this week?', body: 'Hi Evelyn,\n\nYour brand shoots...' } })),
  send: vi.fn(async () => ({ data: { ref: 'r1' } })),
  fill: vi.fn(async () => ({ data: { subject: 'Your event is on the North County calendar', body: 'Hi Mara,\n\n[Add one line about them]\n\nPick a time: https://x' } })),
}))
vi.mock('./deal-email-actions', () => ({ loadDealEmail: mocks.load, draftDealEmailWithVera: mocks.draft, sendDealEmail: mocks.send, startDealEmailFromTemplate: mocks.fill }))

import { DealEmailComposer } from './deal-email-composer'

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  Object.values(mocks).forEach((m) => m.mockClear())
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!
const field = (suffix: string) => host.querySelector(`#deal-email-p1-${suffix}`) as HTMLInputElement | HTMLTextAreaElement

describe('The message box on a Deal project', () => {
  it('opens addressed to the deal contact with Vera\'s draft ready, and sends only on Send', async () => {
    await act(async () => root.render(<DealEmailComposer slug="frequency" planId="p1" />))
    expect(mocks.load).toHaveBeenCalledWith('frequency', 'p1')
    expect(mocks.draft).toHaveBeenCalledTimes(1)
    expect(field('to').value).toBe('evelyn@revereimagery.com')
    expect(host.textContent).toContain('Message Evelyn')
    expect(host.textContent).toContain('Vera wrote this from the deal')
    expect(button('Rewrite with Vera')).toBeTruthy()
    expect(field('subject').value).toBe('Coffee this week?')
    expect(field('body').value).toContain('Hi Evelyn')
    expect(mocks.send).not.toHaveBeenCalled()

    await act(async () => button('Send').click())
    expect(mocks.send).toHaveBeenCalledWith('frequency', 'p1', { email: 'evelyn@revereimagery.com', subject: 'Coffee this week?', body: 'Hi Evelyn,\n\nYour brand shoots...' })
    expect(host.textContent).toContain('Sent to evelyn@revereimagery.com')
  })

  it('opens with the note Vera left waiting on the deal, without asking her again', async () => {
    mocks.load.mockImplementationOnce(async () => ({ data: { email: 'evelyn@revereimagery.com', name: 'Evelyn', draft: { subject: 'Your Thursday shoots', body: 'Hi Evelyn, waiting note' } } }))
    await act(async () => root.render(<DealEmailComposer slug="frequency" planId="p1" />))
    expect(mocks.draft).not.toHaveBeenCalled()
    expect(field('subject').value).toBe('Your Thursday shoots')
    expect(field('body').value).toBe('Hi Evelyn, waiting note')
    expect(button('Rewrite with Vera')).toBeTruthy()
  })

  it('starts from the suggested outreach template, and holds Send until the personal line is written (LIVE-2840)', async () => {
    mocks.load.mockResolvedValueOnce({
      data: { email: 'mara@example.com', name: 'Mara', templates: [{ id: 'found_event', label: 'Event organizer we listed' }], suggested: 'found_event' },
    } as never)
    await act(async () => root.render(<DealEmailComposer slug="frequency" planId="p1" />))
    expect(mocks.draft).toHaveBeenCalledWith('frequency', 'p1', 'found_event')
    const pick = field('template') as unknown as HTMLSelectElement
    expect(pick.value).toBe('found_event')
    await act(async () => {
      pick.value = 'found_event'
      pick.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(mocks.fill).toHaveBeenCalledWith('frequency', 'p1', 'found_event')
    expect(field('body').value).toContain('[Add one line about them]')
    expect(button('Send').disabled).toBe(true)
    expect(host.textContent).toContain('for one true line about them')
  })
})
