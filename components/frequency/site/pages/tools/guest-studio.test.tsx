// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GuestStudio } from './guest-studio'

const mocks = vi.hoisted(() => ({ save: vi.fn(), observe: vi.fn() }))
vi.mock('@/app/(main)/apps/mindmap-studio/actions', () => ({ mapAction: mocks.save }))
vi.mock('@/lib/analytics/observe', () => ({ observe: mocks.observe }))
vi.mock('@/components/mindmap-studio/board', () => ({ Board: () => null }))
vi.mock('next/link', () => ({ default: 'a' }))
let root: ReturnType<typeof createRoot>
const owner = { id: 'account-one', name: '@first-owner' }
const click = async (name: string) => {
  const button = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === name)
  expect(button, name).toBeTruthy()
  await act(async () => {
    button!.click()
  })
}
beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('requestAnimationFrame', () => 0)
  localStorage.clear()
  vi.clearAllMocks()
  const div = document.createElement('div')
  document.body.append(div)
  root = createRoot(div)
  await act(() => root.render(<GuestStudio owner={owner} />))
  await click('Paste notes')
  document.querySelector('textarea')!.value = 'A private launch\n  A secret idea'
  await click('Make my map')
})
afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
it('retains the tab copy on cancel, interrupted save and a changed session', async () => {
  expect(localStorage.length).toBe(0)
  await click('Save to Frequency')
  expect(document.body.textContent).toContain('@first-owner')
  await click('Cancel')
  expect(mocks.save).not.toHaveBeenCalled()
  mocks.save
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ type: 'error', message: 'Sign in again.' })
  for (const text of ['Save could not be confirmed', 'Sign in again.']) {
    await click('Save to Frequency')
    await click('Confirm private save')
    expect(document.body.textContent).toContain(text)
    expect(document.body.textContent).toContain('A secret idea')
  }
  expect(mocks.save.mock.calls.every(([user, req]) => user === owner.id && req.head === null)).toBe(true)
  expect(JSON.stringify(mocks.observe.mock.calls)).not.toMatch(/secret|private launch|first-owner|account-one/)
})
it('only saves after confirmation and refuses a conflicting device write', async () => {
  await click('Keep on this device')
  expect(localStorage.length).toBe(0)
  await click('Confirm device save')
  const key = localStorage.key(0)!
  const another = localStorage.getItem(key)!.replace('secret idea', 'newer idea')
  await click('Keep on this device')
  localStorage.setItem(key, another)
  await click('Confirm device save')
  expect(localStorage.getItem(key)).toBe(another)
  expect(document.body.textContent).toContain('A secret idea')
  expect(mocks.save).not.toHaveBeenCalled()
})

it('previews nested branches as soon as an outline is pasted without creating a draft', async () => {
  await act(() => root.render(<GuestStudio key="new-guest" owner={null} />))
  await click('Paste notes')
  const field = document.querySelector('textarea')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field, 'My trip\n  Stops\n    Museum')
    field.dispatchEvent(new Event('input',{bubbles:true}))
  })
  expect(document.querySelector('h2 + ul')?.textContent).toContain('Museum')
  expect(document.body.textContent).toContain('My trip')
  expect(document.body.textContent).not.toContain('Save editable copy')
})

it('opens on the questions, beside a finished map drawn by the public renderer', async () => {
  await act(() => root.render(<GuestStudio key="questions" owner={null} />))
  const frames = Array.from(document.querySelectorAll('iframe'))
  expect(frames.length).toBeGreaterThan(0)
  expect(frames.every((f) => f.getAttribute('src') === '/tools/mindmap/canvas')).toBe(true)
  expect(frames.every((f) => !f.getAttribute('sandbox')?.includes('allow-same-origin'))).toBe(true)
  expect(document.body.textContent).toContain('What do you want to map?')
  expect(document.querySelector('textarea')).toBeNull()
  await click('Next')
  const name = document.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(name, 'Tide Pool Walks')
    name.dispatchEvent(new Event('input', { bubbles: true }))
  })
  for (let i = 0; i < 12 && !document.body.textContent?.includes('Finish my map'); i++) await click('Next')
  await click('Finish my map')
  expect(document.body.textContent).toContain('Change my answers')
  expect(document.body.textContent).toContain('Fine-tune the branches')
  expect(document.body.textContent).toContain('Tide Pool Walks')
})
