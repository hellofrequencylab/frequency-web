// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The Search tab never shows a failed read as an empty list, and its forms say what went wrong (LIVE-4668).

const m = vi.hoisted(() => ({ history: vi.fn(), competitors: vi.fn() }))
vi.mock('@/lib/seo-tracker/store', () => ({ loadKeywordHistory: m.history, listCompetitors: m.competitors }))
vi.mock('@/lib/seo-tracker/gsc', () => ({ readSearchQueries: async () => null }))
vi.mock('@/app/(main)/admin/insights/seo-actions', () => ({
  addSeoCompetitorAction: vi.fn(), addSeoKeywordAction: vi.fn(), removeSeoCompetitorAction: vi.fn(), removeSeoKeywordAction: vi.fn(),
}))

import { Competition, Competitors, Keywords } from './search-tab'
import { SeoEditForm } from './seo-edit-form'

beforeEach(() => {
  m.history.mockResolvedValue([])
  m.competitors.mockResolvedValue([])
})

describe('the stored lists', () => {
  it('says no check has run only when that was read', async () => {
    expect(renderToStaticMarkup(await Competition())).toContain('No rank check has run yet.')
    m.history.mockRejectedValue(new Error('offline'))
    const html = renderToStaticMarkup(await Competition())
    expect(html).toContain('could not be read just now')
    expect(html).not.toContain('No rank check has run yet.')
  })
  it('says so for the watch list and the competitors too', async () => {
    m.history.mockRejectedValue(new Error('offline'))
    m.competitors.mockRejectedValue(new Error('offline'))
    expect(renderToStaticMarkup(await Keywords())).toContain('The watched keywords could not be read just now')
    expect(renderToStaticMarkup(await Competitors())).toContain('The competitors could not be read just now')
  })
})

describe('an edit form', () => {
  let host: HTMLDivElement
  let root: Root
  afterEach(() => { act(() => root.unmount()); host.remove() })

  async function send(action: (f: FormData) => Promise<{ error?: string }>) {
    host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () => root.render(<SeoEditForm action={action}><input name="domain" defaultValue="" /><button type="submit">Add</button></SeoEditForm>))
    const input = host.querySelector('input')!
    input.value = 'example'
    await act(async () => host.querySelector('form')!.requestSubmit())
    return input
  }

  it('shows the reason and keeps what was typed', async () => {
    const input = await send(async () => ({ error: 'Enter a website like example.com.' }))
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('Enter a website like example.com.')
    expect(input.value).toBe('example')
  })
  it('says a dropped connection did not go through, and lets them try again', async () => {
    const input = await send(async () => { throw new TypeError('Failed to fetch') })
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('did not go through')
    expect(input.value).toBe('example')
    expect(host.querySelector('fieldset')!.disabled).toBe(false)
  })
  it('clears once it is saved', async () => {
    const action = vi.fn(async (_: FormData) => ({}))
    const input = await send(action)
    expect(action.mock.calls[0][0].get('domain')).toBe('example')
    expect(input.value).toBe('')
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })
})
