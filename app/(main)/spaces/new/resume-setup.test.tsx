// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { CreateSpaceWizard } from './create-space-wizard'
import { saveSetup } from './setup-actions'

vi.mock('next/navigation', () => ({ usePathname: () => '/spaces/new', useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('./setup-actions', () => ({ saveSetup: vi.fn(), finishSetup: vi.fn() }))
const save = vi.mocked(saveSetup)
const choices = [{ id: 'business:service', type: 'business', variant: 'service', label: 'Service', hint: 'Services' }]
let el: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  el = document.createElement('div')
  document.body.appendChild(el)
  root = createRoot(el)
  save.mockReset().mockResolvedValue(true)
})
afterEach(() => {
  act(() => root.unmount())
  el.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const button = (text: string) => Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes(text))!
it('resumes the saved step and choices on a fresh mount, without creating a Space', async () => {
  act(() => root.render(<CreateSpaceWizard profileId="alice" choices={choices} />))
  act(() => button('Host events').click())
  act(() => button('Continue').click())
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
  const [id, raw] = save.mock.calls.at(-1)!
  expect(id).toEqual('alice')
  expect(JSON.parse(raw!)).toMatchObject({ step: 'model', intents: ['events'] })
  act(() => root.unmount())
  root = createRoot(el)
  act(() => root.render(<CreateSpaceWizard profileId="alice" choices={choices} savedSetup={raw!} />))
  act(() => button('Continue setup').click())
  expect(el.querySelector('[aria-current="step"]')?.textContent).toContain('Setup')
  expect(el.textContent).toContain('Host events')
})
it('displays a failed save and retries without changing the selection', async () => {
  save.mockResolvedValueOnce(false)
  act(() => root.render(<CreateSpaceWizard profileId="alice" choices={choices} />))
  act(() => button('Host events').click())
  await act(async () => { await vi.advanceTimersByTimeAsync(600) })
  expect(el.textContent).toContain('could not be saved')
  await act(async () => { button('Try again').click() })
  expect(el.textContent).toContain('Setup saved to your drafts')
  expect(save.mock.calls[0][1]).toEqual(save.mock.calls[1][1])
})
