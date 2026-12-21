// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { VeraLayoutMemory } from './vera-layout-memory'

const manage = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/settings/notifications/layout-memory', () => ({ myLayoutPreference: manage }))
let host: HTMLDivElement, root: Root
beforeEach(() => {
  manage.mockReset()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.createElement('div')
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})
async function click(label: string) {
  const button = [...host.querySelectorAll('button')].find(b => b.textContent === label)
  expect(button).toBeDefined()
  await act(async () => { button!.click() })
}
it('requires a deliberate check and a separate save before sharing the reviewed preset', async () => {
  act(() => root.render(<VeraLayoutMemory buttonClass="" choice="quiet" />))
  expect(manage).not.toHaveBeenCalled()
  expect(host.textContent).not.toContain('Remember Centered')
  manage.mockResolvedValueOnce({ data: { token: 'first', layout: null } })
  await click('Check saved layout')
  manage.mockResolvedValueOnce({ data: { token: 'second', layout: 'quiet' } })
  await click('Remember Centered')
  expect(manage).toHaveBeenLastCalledWith({ token: 'first', layout: 'quiet' })
  expect(host.textContent).toContain('Saved layout: Centered')
  manage.mockResolvedValueOnce({ data: { token: 'third', layout: null } })
  await click('Forget layout')
  expect(manage).toHaveBeenLastCalledWith({ token: 'second', layout: null })
  expect(host.textContent).toContain('Layout forgotten.')
})
it('discards stale controls on an access change or failed check', async () => {
  act(() => root.render(<VeraLayoutMemory buttonClass="" choice={null} />))
  manage.mockResolvedValueOnce({ data: { token: 'first', layout: 'bold' } })
  await click('Check saved layout')
  expect(host.textContent).not.toContain('Remember Bold')
  manage.mockResolvedValueOnce({ error: 'Memory is off.' })
  await click('Check saved layout')
  expect(host.textContent).toContain('Memory is off.')
  expect(host.textContent).not.toContain('Bold')
  expect(host.textContent).not.toContain('Forget layout')
  manage.mockRejectedValueOnce(new Error('offline'))
  await click('Check saved layout')
  expect(host.textContent).toContain('Could not verify')
})
