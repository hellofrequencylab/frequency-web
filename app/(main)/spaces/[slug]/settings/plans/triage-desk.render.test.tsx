// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ refresh: vi.fn() }))
const actions = vi.hoisted(() => ({
  fileRequest: vi.fn(async () => ({ data: { id: 'new' } })),
  acceptRequest: vi.fn(async () => ({ data: undefined })),
  deferRequest: vi.fn(async () => ({ data: undefined })),
  declineRequest: vi.fn(async () => ({ data: undefined })),
  restoreRequest: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))
vi.mock('./triage-actions', () => actions)

import { TriageDesk } from './triage-desk'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const TEAM = [
  { id: 'u1', name: 'Daniel Tyack' },
  { id: 'u2', name: 'Emily Ross' },
]
const REQUESTS = [{ id: 'r1', title: 'Export the guest list', notes: 'Hosts ask weekly.', askedBy: 'Emily Ross', askedOn: '2026-12-10T12:00:00.000Z' }]

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  for (const m of [nav.refresh, ...Object.values(actions)]) m.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})
const draw = (requests = REQUESTS) => act(() => root.render(<TriageDesk slug="meld" requests={requests} team={TEAM} viewerId="u1" />))
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement
const type = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the Triage desk', () => {
  it('lists who asked and when, and says the desk is clear when nothing waits', () => {
    draw()
    expect(host.querySelector('[data-triage-request="r1"]')!.textContent).toContain('Asked by Emily Ross')
    draw([])
    expect(host.textContent).toContain('Triage is clear')
  })

  it('accepts only after an owner is picked, and hands the request to them', async () => {
    draw()
    await act(async () => button('Accept').click())
    expect(actions.acceptRequest).not.toHaveBeenCalled()
    const pick = host.querySelector('#triage-owner-r1') as HTMLSelectElement
    await act(async () => {
      pick.value = 'u2'
      pick.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => button('Accept and make it Active').click())
    expect(actions.acceptRequest).toHaveBeenCalledWith('meld', 'r1', 'u2')
    expect(nav.refresh).toHaveBeenCalled()
  })

  it('puts a request off, and offers Undo after a Won’t do', async () => {
    draw()
    await act(async () => button('Not now').click())
    expect(actions.deferRequest).toHaveBeenCalledWith('meld', 'r1')
    await act(async () => button("Won't do").click())
    expect(actions.declineRequest).toHaveBeenCalledWith('meld', 'r1')
    await act(async () => button('Undo').click())
    expect(actions.restoreRequest).toHaveBeenCalledWith('meld', 'r1')
  })

  it('files a request from the main button, and says why when it is refused', async () => {
    actions.fileRequest.mockResolvedValueOnce({ error: 'You do not have access to this Space.' } as never)
    draw([])
    await act(async () => button('File a request').click())
    await act(async () => type(host.querySelector('#triage-title') as HTMLInputElement, 'Dark mode'))
    await act(async () => (host.querySelector('[data-triage-file]') as HTMLFormElement).requestSubmit())
    expect(actions.fileRequest).toHaveBeenCalledWith('meld', 'Dark mode', '')
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('You do not have access')
  })
})
