// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FlowWebApp } from './app'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const owner = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/lib/flowweb/app-actions', () => ({ manageOwnerFlow: owner.run }))
const pulse = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 2.', 'Check the public calendar before sharing a roundup.', 'On-site event details'],
}
const copy = vi.fn()
let host: HTMLDivElement
let root: Root
function choose(id: string) {
  const select = host.querySelector('select')!
  act(() => {
    select.value = id
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
async function click(text: string) {
  const button = [...host.querySelectorAll('button')].find(el => el.textContent === text)
  expect(button).toBeTruthy()
  await act(async () => button!.click())
}
beforeEach(() => {
  vi.resetAllMocks()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<FlowWebApp spaceId="space" />))
  owner.run.mockResolvedValue({ ok: true, preview: pulse })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  Reflect.deleteProperty(navigator, 'clipboard')
})
it('runs one review, copies only on request and keeps report details out of the handoff', async () => {
  choose('local-pulse')
  expect(host.textContent).toContain('Source · Public Space events')
  expect(host.textContent).not.toContain('Schedule this flow')
  expect(owner.run).not.toHaveBeenCalled()
  await click('Preview flow')
  expect(owner.run).toHaveBeenCalledWith('space', { command: 'preview', id: 'local-pulse' })
  expect(host.textContent).toContain('On-site event details')
  expect(copy).not.toHaveBeenCalled()
  await click('Copy report')
  expect(copy).toHaveBeenCalledWith([pulse.title, ...pulse.lines].join('\n'))
  await click('Use my AI')
  await click('Review request')
  await click('Copy request')
  expect(copy.mock.calls[1][0]).toContain('2 public events')
  expect(copy.mock.calls[1][0]).not.toContain('On-site event details')
  expect(owner.run).toHaveBeenCalledOnce()
})
it('removes old evidence on a failed refresh and on recipe change', async () => {
  choose('local-pulse')
  await click('Preview flow')
  owner.run.mockResolvedValueOnce({ ok: false, error: 'Access changed.' })
  await click('Refresh preview')
  expect(host.querySelector('[role=alert]')?.textContent).toBe('Access changed.')
  expect(host.textContent).not.toContain('On-site event details')
  expect(host.textContent).not.toContain('Use my AI')
  await click('Preview flow')
  expect(host.textContent).toContain('On-site event details')
  choose('today')
  expect(host.textContent).not.toContain('On-site event details')
  expect(host.textContent).not.toContain('Use my AI')
})
