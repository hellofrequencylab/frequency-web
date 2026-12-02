// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState } from '@/lib/sites/editor/state'
import type { LayerElement } from '@/lib/sites/editor/element-sync'
import { WebsiteEditorShell } from './shell'

// LIVE-2678: the rail half of Layers per element. The selected section's elements are rows under it; a row picks its
// element (the canvas scrolls to it, the inspector to its field), and an element clicked on the canvas lights and scrolls
// its row. The canvas is a stand-in that keeps the props the shell hands it.
type CanvasProps = { selectedId: string | null; selectedEl?: string | null; revealEl?: number; onSelect: (id: string) => void; onElementSelect?: (id: string, name: string | null) => void; onElements?: (id: string, list: LayerElement[]) => void }
const canvas = vi.hoisted(() => ({ props: null as unknown as CanvasProps }))
vi.mock('@/lib/theme/design', () => ({ SITE_DESIGN: 'frequency' }))
vi.mock('next/dynamic', () => ({ default: () => (props: CanvasProps) => { canvas.props = props; return <div>canvas</div> } }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/spaces/site-menu-editor', () => ({ SiteMenuEditor: () => null }))
vi.mock('./editor.css', () => ({}))
const scroll = vi.fn()
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: scroll })
})

const config: Config = { components: { Hero: { label: 'Hero', fields: { title: { type: 'text', label: 'Heading' }, lead: { type: 'textarea', label: 'Lead' } }, render: () => null } } } as unknown as Config
const initial: WebsiteEditorState = { v: 1, revision: 0, published: null, versions: [], draft: { theme: 'Menswork', pages: [
  { slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [{ type: 'Hero', props: { id: 'one', title: 'First', lead: 'Hello' } }, { type: 'Hero', props: { id: 'two', title: 'Second', lead: 'There' } }] } },
] } }
const elements: LayerElement[] = [{ name: 'title', label: 'Heading', depth: 0, kind: 'text' }, { name: 'lead', label: 'Lead', depth: 0, kind: 'text' }, { name: 'image', label: 'Image', depth: 0, kind: 'picture' }]
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((cleanup) => cleanup()); scroll.mockClear() })
function mount() {
  const node = document.createElement('div'); document.body.append(node); const root = createRoot(node)
  act(() => root.render(<WebsiteEditorShell host="hearts.example" brandName="Hearts" author="Owner Person" initial={structuredClone(initial)} config={config} live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }} origin="https://frequency.example" onSave={vi.fn()} />))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const section = (id: string) => node.querySelector<HTMLButtonElement>(`.rail [data-layer-id="${id}"]`)!
  const element = (name: string) => node.querySelector<HTMLButtonElement>(`.rail [data-layer-el="${name}"]`)
  return { node, section, element }
}

it('lists the selected section\'s elements under its row, and only that section\'s', () => {
  const { section, element } = mount()
  expect(element('title')).toBeNull()
  act(() => section('two').click())
  act(() => canvas.props.onElements!('two', elements))
  expect([...section('two').parentElement!.querySelectorAll('[data-layer-el]')].map((row) => row.textContent)).toEqual(['Heading', 'Lead', 'Image'])
  // A report for a section that is not selected draws nothing.
  act(() => canvas.props.onElements!('one', elements))
  expect(section('one').parentElement!.querySelector('[data-layer-el]')).toBeNull()
})

it('a rail row picks its element: the canvas scrolls to it and the inspector to its field', () => {
  const { node, section, element } = mount()
  act(() => section('two').click())
  act(() => canvas.props.onElements!('two', elements))
  const before = canvas.props.revealEl ?? 0
  scroll.mockClear()
  act(() => element('lead')!.click())
  expect(canvas.props.selectedId).toBe('two')
  expect(canvas.props.selectedEl).toBe('lead')
  expect(canvas.props.revealEl).toBe(before + 1)
  expect(element('lead')!.getAttribute('aria-pressed')).toBe('true')
  const field = node.querySelector('[data-field="lead"]')
  expect(field).toBeTruthy()
  expect(scroll.mock.contexts).toContain(field)
  // Picking the same row again after scrolling away is a new pick, so the canvas scrolls again.
  act(() => element('lead')!.click())
  expect(canvas.props.revealEl).toBe(before + 2)
})

it('an element clicked on the canvas lights its row and scrolls the rail and the inspector to it', () => {
  const { node, section, element } = mount()
  act(() => { canvas.props.onSelect('two'); canvas.props.onElementSelect!('two', 'title') })
  act(() => canvas.props.onElements!('two', elements))
  expect(section('two').getAttribute('aria-pressed')).toBe('true')
  expect(element('title')!.getAttribute('aria-pressed')).toBe('true')
  expect(scroll.mock.contexts).toContain(element('title'))
  expect(scroll.mock.contexts).toContain(node.querySelector('[data-field="title"]'))
  // A canvas click never bumps the rail's reveal count: the element is already on screen.
  expect(canvas.props.revealEl ?? 0).toBe(0)
  // A click on the section's own space drops the element and scrolls the rail to the section row.
  scroll.mockClear()
  act(() => { canvas.props.onSelect('one'); canvas.props.onElementSelect!('one', null) })
  expect(canvas.props.selectedEl).toBeNull()
  expect(scroll.mock.contexts).toContain(section('one'))
})

it('a section picked in the rail drops the element picked before it', () => {
  const { section } = mount()
  act(() => { canvas.props.onSelect('two'); canvas.props.onElementSelect!('two', 'title') })
  expect(canvas.props.selectedEl).toBe('title')
  act(() => section('one').click())
  expect(canvas.props.selectedId).toBe('one')
  expect(canvas.props.selectedEl).toBeNull()
})
