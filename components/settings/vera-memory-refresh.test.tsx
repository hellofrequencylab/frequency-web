// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { VeraMemoryPanel } from './vera-memory-panel'

const manage = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/settings/notifications/memory-actions', () => ({ manageMyMemory: manage }))

afterEach(() => {
  manage.mockReset()
  vi.unstubAllGlobals()
})

it.each(['session', 'network'])('hides old private details when refresh fails (%s)', async failure => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.createElement('div')
  const root = createRoot(host)
  const click = async (label: string) => {
    const button = [...host.querySelectorAll('button')].find(b => b.textContent === label)
    expect(button).toBeDefined()
    await act(async () => { button!.click() })
  }
  const response = { data: { revision: 'one', summary: 'Old summary',
    entries: [{ field: 'goals', index: 0, value: 'Old detail', origin: null }] } }
  try {
    act(() => root.render(<VeraMemoryPanel />))
    manage.mockResolvedValueOnce(response)
    await click('Review saved details')
    expect(host.textContent).toContain('Old detail')
    await click('Clear saved memory')
    if (failure === 'session') manage.mockResolvedValueOnce({ error: 'Sign in again.' })
    else manage.mockRejectedValueOnce(new Error('offline'))
    await click('Refresh details')
    expect(host.textContent).not.toContain('Old detail')
    expect(host.textContent).not.toContain('Old summary')
    expect(host.textContent).not.toContain('No saved memory')
    expect(host.textContent).toContain(failure === 'session' ? 'Sign in again.' : 'Could not verify')
    manage.mockResolvedValueOnce(response)
    await click('Review saved details')
    expect(host.textContent).toContain('Old detail')
    expect(host.textContent).not.toContain('Erase all')
  } finally {
    act(() => root.unmount())
  }
})
