// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const h = vi.hoisted(() => ({ remove: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: h.push, refresh: () => {} }) }))
vi.mock('@/lib/crm/delete-contact-actions', () => ({ deleteSpaceContact: h.remove }))
import { DeleteContactButton } from './delete-contact-button'

let box: HTMLDivElement, root: Root
const button = (text: string, last = false) => {
  const all = [...document.querySelectorAll('button')].filter((b) => b.textContent?.trim() === text)
  return last ? all[all.length - 1] : all[0]
}
const press = (el: HTMLElement) => act(async () => { el.click() })
beforeEach(() => {
  vi.clearAllMocks()
  h.remove.mockResolvedValue({ data: undefined })
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
  act(() => root.render(<DeleteContactButton spaceId="s1" slug="studio" contactId="c1" name="Jane Doe" backHref="/spaces/studio/crm" />))
})
afterEach(() => { act(() => root.unmount()); box.remove(); document.body.style.overflow = '' })

it('says the messages are kept without the person, before anything is deleted', async () => {
  await press(button('Delete contact'))
  const said = document.querySelector('[role="dialog"]')?.textContent ?? ''
  expect(said).toContain('Delete Jane Doe?')
  expect(said).toContain('Messages they sent you are kept in Relay, without their name or email.')
  expect(said).toContain('Deleted contact')
  expect(said).toContain('If they asked not to be emailed, that still holds.')
  expect(said).toContain('This cannot be undone.')
  expect(h.remove).not.toHaveBeenCalled()
  await press(button('Keep contact'))
  expect(document.querySelector('[role="dialog"]')).toBeNull()
  expect(h.remove).not.toHaveBeenCalled()
})
it('deletes once confirmed and goes back to the contacts', async () => {
  await press(button('Delete contact'))
  await press(button('Delete contact', true))
  expect(h.remove.mock.calls).toEqual([['s1', 'studio', 'c1']])
  expect(h.push).toHaveBeenCalledWith('/spaces/studio/crm')
})
it('stays open and says why when it could not', async () => {
  h.remove.mockResolvedValue({ error: 'A question from this person is still arriving.' })
  await press(button('Delete contact'))
  await press(button('Delete contact', true))
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('still arriving')
  expect(h.push).not.toHaveBeenCalled()
})
