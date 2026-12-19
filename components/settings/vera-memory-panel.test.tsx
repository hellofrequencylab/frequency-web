// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { VeraMemoryPanel } from './vera-memory-panel'

const manage = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/settings/notifications/memory-actions', () => ({ manageMyMemory: manage }))

const host = document.createElement('div')
const root = createRoot(host)
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

it('fetches only on request, shows a failed edit, and confirms before erasing', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.appendChild(host)
  act(() => root.render(<VeraMemoryPanel />))
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find(b => b.textContent === label)
    expect(button).toBeDefined()
    await act(async () => { button!.click() })
  }
  expect(manage).not.toHaveBeenCalled()
  manage.mockResolvedValueOnce({ data: {
    revision: 'one', summary: 'Initial summary',
    entries: [{ field: 'goals', index: 0, value: 'Thursday', origin: null }],
  } })
  await click('Review saved details')
  expect(host.textContent).toContain('Thursday')
  await click('Edit')
  manage.mockResolvedValueOnce({ error: 'Refresh and try again.' })
  await click('Save')
  expect(host.textContent).toContain('Refresh and try again.')
  expect(host.querySelector('input')?.value).toBe('Thursday')
  await click('Cancel')
  await click('Clear saved memory')
  expect(manage).toHaveBeenCalledTimes(2)
  manage.mockResolvedValueOnce({ data: null })
  await click('Erase all')
  expect(manage).toHaveBeenLastCalledWith({ kind: 'clear', revision: 'one' })
  expect(host.textContent).toContain('No saved memory')
  expect(host.textContent).not.toContain('Initial summary')
})
