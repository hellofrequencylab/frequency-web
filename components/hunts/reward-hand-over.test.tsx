// @vitest-environment jsdom
// LIVE-4741: the player's code and the staff phone that scans it.
import { act, StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
import { RewardPanel } from './reward-panel'
import { StationTerminal } from './station-terminal'

let root: Root
let box: HTMLDivElement
const fetchMock = vi.fn()
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  vi.stubGlobal('fetch', fetchMock)
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => {
  await act(async () => root.unmount())
  box.remove()
  fetchMock.mockReset()
  vi.unstubAllGlobals()
})
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
const button = (text: string) => [...box.querySelectorAll('button')].find((b) => b.textContent?.includes(text))

it('shows a code only for a reward the player holds', async () => {
  fetchMock.mockResolvedValue({ json: async () => ({ ok: true, token: 'g1.sample.code', svg: '<svg></svg>' }) })
  await act(async () => root.render(<RewardPanel runId="r1" rewards={[{ key: 'a', title: 'Tea', state: 'held', grantId: 'g' }, { key: 'b', title: 'Pin', state: 'used' }]} />))
  expect(box.textContent).toContain('Collected.')
  expect([...box.querySelectorAll('button')]).toHaveLength(1)
  await act(async () => button('Show my code')!.click())
  await settle()
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ grantId: 'g' })
  expect(box.querySelector('[role="img"] svg')).not.toBeNull()
  expect(button('Copy the code')).toBeTruthy()
})

it('looks up a scanned code at once and takes it out of the address', async () => {
  fetchMock.mockResolvedValue({ status: 200, json: async () => ({ ok: false, reason: 'expired', message: 'Ask for a new code.' }) })
  window.history.replaceState(null, '', '/hunts/station#g1.sample.code')
  await act(async () => root.render(<StrictMode><StationTerminal /></StrictMode>))
  await settle()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock.mock.calls[0][1].body).toContain('g1.sample.code')
  expect(window.location.hash).toBe('')
})
