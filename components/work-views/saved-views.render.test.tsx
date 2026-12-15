// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavedView } from '@/lib/work-views/saved-views'

const mocks = vi.hoisted(() => ({
  listWorkViews: vi.fn(async (): Promise<SavedView[]> => []),
  saveWorkView: vi.fn(async (): Promise<{ data: { id: string } } | { error: string }> => ({ data: { id: 'v-new' } })),
  shareWorkView: vi.fn(async () => ({ data: undefined })),
  removeWorkView: vi.fn(async () => ({ data: undefined })),
}))
vi.mock('@/lib/work-views/saved-view-actions', () => mocks)

import { SavedViews } from './saved-views'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  for (const m of Object.values(mocks)) m.mockClear()
  mocks.listWorkViews.mockResolvedValue([])
  mocks.saveWorkView.mockResolvedValue({ data: { id: 'v-new' } })
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const starters = [{ key: 'mine', name: 'My projects', query: { owner: 'me' } }]
const flush = async () => {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}
const mount = async (query: Record<string, string>, onOpen = vi.fn()) => {
  await act(async () => root.render(<SavedViews slug="lab" screen="projects" query={query} starters={starters} allLabel="All projects" onOpen={onOpen} />))
  await flush()
  return onOpen
}
const button = (name: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === name) as HTMLButtonElement | undefined
const setInput = (el: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('SavedViews', () => {
  it('lists the plain screen, the starters and the saved views, and marks the one that is open', async () => {
    mocks.listWorkViews.mockResolvedValue([
      { id: 'v1', name: 'Events board', query: { view: 'board', kind: 'events' }, shared: false, mine: true },
      { id: 'v2', name: 'Team done', query: { status: 'done' }, shared: true, mine: false },
    ])
    const onOpen = await mount({ kind: 'events', view: 'board' })
    expect(mocks.listWorkViews).toHaveBeenCalledWith('lab', 'projects')
    const chips = [...host.querySelectorAll('[data-saved-view]')] as HTMLButtonElement[]
    expect(chips.map((c) => [c.textContent, c.getAttribute('aria-pressed')])).toEqual([
      ['All projects', 'false'],
      ['My projects', 'false'],
      ['Events board', 'true'],
      ['Team done', 'false'],
    ])
    expect(button('Save view')).toBeUndefined()
    await act(async () => chips[3].click())
    expect(onOpen).toHaveBeenCalledWith({ status: 'done' })
  })

  it('offers Save view only for a view that has no name yet, and saves it with its name and sharing', async () => {
    await mount({})
    expect(button('Save view')).toBeUndefined()
    act(() => root.unmount())
    root = createRoot(host)
    await mount({ status: 'overdue', group: 'owner' })
    await act(async () => button('Save view')!.click())
    const box = host.querySelector('input[aria-label="Name this view"]') as HTMLInputElement
    await act(async () => setInput(box, 'Late by owner'))
    await act(async () => (host.querySelector('[data-saved-view-form] input[type="checkbox"]') as HTMLInputElement).click())
    await act(async () => button('Save')!.click())
    await flush()
    expect(mocks.saveWorkView).toHaveBeenCalledWith('lab', 'projects', { name: 'Late by owner', query: { status: 'overdue', group: 'owner' }, shared: true })
    expect(host.querySelector('[data-saved-view-form]')).toBeNull()
    expect(mocks.listWorkViews).toHaveBeenCalledTimes(3)
  })

  it('says why a save was refused and keeps the form open', async () => {
    mocks.saveWorkView.mockResolvedValue({ error: 'You already have a view with that name.' })
    await mount({ status: 'done' })
    await act(async () => button('Save view')!.click())
    await act(async () => setInput(host.querySelector('input[aria-label="Name this view"]') as HTMLInputElement, 'Done'))
    await act(async () => button('Save')!.click())
    await flush()
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('You already have a view with that name.')
    expect(host.querySelector('[data-saved-view-form]')).not.toBeNull()
  })

  it('lets its maker share or remove the open view, and nobody else', async () => {
    mocks.listWorkViews.mockResolvedValue([{ id: 'v1', name: 'Done', query: { status: 'done' }, shared: false, mine: true }])
    await mount({ status: 'done' })
    expect(host.querySelector('[data-saved-view-own="v1"]')!.textContent).toContain('Only you see it.')
    await act(async () => button('Share with the team')!.click())
    await flush()
    expect(mocks.shareWorkView).toHaveBeenCalledWith('lab', 'v1', true)
    await act(async () => button('Remove view')!.click())
    await flush()
    expect(mocks.removeWorkView).toHaveBeenCalledWith('lab', 'v1')
    act(() => root.unmount())
    root = createRoot(host)
    mocks.listWorkViews.mockResolvedValue([{ id: 'v2', name: 'Done', query: { status: 'done' }, shared: true, mine: false }])
    await mount({ status: 'done' })
    expect(host.querySelector('[data-saved-view-own]')).toBeNull()
    expect(button('Remove view')).toBeUndefined()
  })
})
