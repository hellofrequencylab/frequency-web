// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Data } from '@/lib/page-editor/types'
import { WebsiteCanvas } from './canvas'

// LIVE-4638: the Daniel Tyack preview (a private theme kit, not the block document) is picked and moved like any other site.
vi.mock('../site-chrome', async (importOriginal) => ({ ...await importOriginal<typeof import('../site-chrome')>(), SiteChrome: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('../website-document', () => ({ WebsiteDocument: () => null }))

const doc: Data = { root: {}, content: [] }
const defaults: ComponentProps<typeof WebsiteCanvas> = {
  doc, theme: 'DanielTyack', danielTyackPreview: true, device: 'desktop', config: { components: {} }, live: { events: [], circles: [], journeys: [] },
  links: { origin: 'https://frequency.example', slug: 'danieltyack', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }, nav: [], origin: 'https://frequency.example', title: 'Home', brandName: 'Daniel Tyack', selectedId: null, preview: false, comments: [], onSelect: vi.fn(), onEdit: vi.fn(), onAction: vi.fn(), onInsert: vi.fn(),
}
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })
afterAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false }) })

async function mount(props: Partial<ComponentProps<typeof WebsiteCanvas>>) {
  const container = document.createElement('div'); document.body.appendChild(container)
  const root = createRoot(container)
  const render = (next: Partial<ComponentProps<typeof WebsiteCanvas>>) => act(() => root.render(<WebsiteCanvas {...defaults} {...props} {...next} />))
  render({})
  const frame = () => container.querySelector('iframe')!.contentDocument!
  await act(async () => { await vi.waitFor(() => expect(frame().querySelector('[data-theme-section="kit-home-hero"]')).not.toBeNull()) })
  return { render, frame, done: () => { act(() => root.unmount()); container.remove() } }
}

it('a click on a kit section picks it and the named element under the pointer, without following its button', async () => {
  const onSelect = vi.fn(), onElementSelect = vi.fn()
  const view = await mount({ onSelect, onElementSelect, onKitDisplay: vi.fn() })
  act(() => view.frame().querySelector('[data-theme-section="kit-home-hero"] h1 em')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  expect(onSelect).toHaveBeenLastCalledWith('kit-home-hero')
  expect(onElementSelect).toHaveBeenLastCalledWith('kit-home-hero', 'title')
  // The story's "Read the story" button would open About in the preview; while editing it only picks.
  act(() => view.frame().querySelector<HTMLElement>('[data-theme-section="kit-home-story"] [data-el="action"]')!.click())
  expect(onElementSelect).toHaveBeenLastCalledWith('kit-home-story', 'action')
  expect(view.frame().querySelector('main h1')?.textContent).toContain('Founder.')
  view.done()
})

it('the picked kit section lists its elements for the rail and carries move and resize handles', async () => {
  const onElements = vi.fn()
  const view = await mount({ onElements, onKitDisplay: vi.fn(), selectedId: 'kit-home-hero' })
  expect(onElements).toHaveBeenLastCalledWith('kit-home-hero', expect.arrayContaining([expect.objectContaining({ name: 'title' }), expect.objectContaining({ name: 'photo' }), expect.objectContaining({ name: 'badge' })]))
  const hero = view.frame().querySelector<HTMLElement>('[data-theme-section="kit-home-hero"]')!
  expect(hero.dataset.kitSelected).toBe('true')
  expect(hero.querySelectorAll('.we-layout-handles').length).toBeGreaterThanOrEqual(5)
  view.done()
})

it('draws the draft placements from the home page, and in Preview nothing is picked', async () => {
  const onSelect = vi.fn()
  const kitDoc: Data = { root: { props: { websiteLayout: { 'kit-home-hero': { desktop: { placements: { title: { column: 4, span: 6, row: 1 } } } } } } }, content: [] }
  const view = await mount({ onSelect, kitDoc, preview: true, onKitDisplay: vi.fn() })
  const sheet = Array.from(view.frame().querySelectorAll('style[data-kit-draft]')).map((style) => style.textContent).join('')
  expect(sheet).toContain('[data-el="title"]{grid-column:4/span 6;grid-row:1}')
  act(() => view.frame().querySelector('[data-theme-section="kit-home-hero"] h1')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  expect(onSelect).not.toHaveBeenCalled()
  view.done()
})

it('without a kit writer (the published preview) the kit stays a plain preview', async () => {
  const onSelect = vi.fn()
  const view = await mount({ onSelect })
  act(() => view.frame().querySelector('[data-theme-section="kit-home-hero"] h1')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })))
  expect(onSelect).not.toHaveBeenCalled()
  view.done()
})
