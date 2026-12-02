// @vitest-environment jsdom
import { act, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import type { Data } from '@/lib/page-editor/types'
import { WebsiteCanvas } from './canvas'

// LIVE-2678: the canvas half of Layers per element. A click on an element names it to the editor, the selected section
// reports the elements it draws, and an element picked in the rail is lit and scrolled into view.
vi.mock('../site-chrome', async (importOriginal) => ({ ...await importOriginal<typeof import('../site-chrome')>(), SiteChrome: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('../website-document', () => ({ WebsiteDocument: ({ doc, wrapSection }: { doc: Data; wrapSection?: (node: ReactNode, indexes: number[]) => ReactNode }) => <>{doc.content.map((block, i) => {
  const node = <div className="site-doc-section" data-el-root><p data-el="eyebrow">Kicker {i}</p><h2 data-el="title"><span>Heading {i}</span></h2><div data-el-group><article data-el="cards.0">Card A</article><article data-el="cards.1">Card B</article></div></div>
  return wrapSection ? <div key={block.props.id}>{wrapSection(node, [i])}</div> : node
})}</> }))

const doc: Data = { root: {}, content: [{ type: 'Hero', props: { id: 'one' } }, { type: 'Hero', props: { id: 'two' } }] }
const defaults: ComponentProps<typeof WebsiteCanvas> = {
  doc, theme: 'Menswork', device: 'desktop', config: { components: { Hero: { label: 'Hero', fields: { title: { type: 'text', label: 'Heading' }, cards: { type: 'array', label: 'Cards' } }, render: () => null } } } as unknown as ComponentProps<typeof WebsiteCanvas>['config'], live: { events: [], circles: [], journeys: [] },
  links: { origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }, nav: [], origin: 'https://frequency.example', title: 'Home', brandName: 'Hearts', selectedId: null, preview: false, comments: [], onSelect: vi.fn(), onEdit: vi.fn(), onAction: vi.fn(), onInsert: vi.fn(),
}
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }) })
afterAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false }) })

function mount(props: Partial<ComponentProps<typeof WebsiteCanvas>>) {
  const container = document.createElement('div'); document.body.appendChild(container)
  const root = createRoot(container)
  const render = (next: Partial<ComponentProps<typeof WebsiteCanvas>>) => act(() => root.render(<WebsiteCanvas {...defaults} {...props} {...next} />))
  render({})
  const frame = () => container.querySelector('iframe')!.contentDocument!
  const section = (id: string) => frame().querySelector<HTMLElement>(`.we-section[data-block-id="${id}"]`)!
  return { render, frame, section, done: () => { act(() => root.unmount()); container.remove() } }
}

it('names the element a click lands in, after selecting its section; the section space names none', () => {
  const onSelect = vi.fn(), onElementSelect = vi.fn()
  const view = mount({ onSelect, onElementSelect })
  act(() => view.section('two').querySelector('h2 span')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(onSelect).toHaveBeenLastCalledWith('two')
  expect(onElementSelect).toHaveBeenLastCalledWith('two', 'title')
  act(() => view.section('two').querySelector('[data-el="cards.1"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(onElementSelect).toHaveBeenLastCalledWith('two', 'cards.1')
  act(() => view.section('two').querySelector('.site-doc-section')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(onElementSelect).toHaveBeenLastCalledWith('two', null)
  view.done()
})

it('reports the selected section\'s elements, labelled from its fields, for the rail', () => {
  const onElements = vi.fn()
  const view = mount({ onElements, selectedId: 'one' })
  expect(onElements).toHaveBeenLastCalledWith('one', [
    expect.objectContaining({ name: 'eyebrow', label: 'Eyebrow', depth: 0 }),
    expect.objectContaining({ name: 'title', label: 'Heading' }),
    expect.objectContaining({ name: 'cards.0', label: 'Cards 1' }),
    expect.objectContaining({ name: 'cards.1', label: 'Cards 2' }),
  ])
  view.render({ selectedId: 'two' })
  expect(onElements.mock.lastCall?.[0]).toBe('two')
  view.done()
})

it('lights the element the rail picked and scrolls it into view only for a rail pick', () => {
  const scroll = vi.fn()
  const view = mount({ selectedId: 'two' })
  const card = () => view.section('two').querySelector<HTMLElement>('[data-el="cards.1"]')!
  // The canvas is a real iframe, with its own element classes: stub the one element.
  card().scrollIntoView = scroll
  card().getBoundingClientRect = () => ({ top: 2000, bottom: 2100, height: 100, left: 0, right: 100, width: 100, x: 0, y: 2000, toJSON: () => ({}) })
  // A canvas click names the element without a rail pick: lit, never scrolled.
  view.render({ selectedEl: 'cards.1' })
  expect(card().getAttribute('data-site-el-selected')).toBe('true')
  expect(scroll).not.toHaveBeenCalled()
  // The rail picks it: off screen, so it scrolls into view.
  view.render({ selectedEl: 'cards.1', revealEl: 1 })
  expect(scroll).toHaveBeenCalledTimes(1)
  expect(scroll.mock.contexts[0]).toBe(card())
  // Picking another element moves the light; the section's other elements stay dark.
  view.render({ selectedEl: 'title', revealEl: 2 })
  expect(card().hasAttribute('data-site-el-selected')).toBe(false)
  expect(view.section('two').querySelector('[data-el="title"]')!.getAttribute('data-site-el-selected')).toBe('true')
  expect(view.section('one').querySelector('[data-site-el-selected]')).toBeNull()
  view.done()
})
