// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState } from '@/lib/sites/editor/state'
import { WebsiteEditorShell } from './shell'

vi.mock('@/lib/theme/design', () => ({ SITE_DESIGN: 'frequency' }))
vi.mock('next/dynamic', () => ({ default: () => () => <div>canvas</div> }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/spaces/site-menu-editor', () => ({ SiteMenuEditor: () => null }))
vi.mock('./editor.css', () => ({}))
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) })

const config = { components: {
  EditorialSection: { label: 'Story', fields: { title: { type: 'text' } }, render: () => null },
  SpaceContact: { label: 'Contact', fields: {}, render: () => null },
} } as unknown as Config
const initial: WebsiteEditorState = {
  v: 1, revision: 0, published: null, versions: [],
  draft: { theme: 'Menswork', pages: [
    { slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [] } },
  ] },
}
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((cleanup) => cleanup()) })
function mount() {
  const node = document.createElement('div'); document.body.append(node); const root = createRoot(node)
  const onSave = vi.fn(async (_revision: number, draft: typeof initial.draft, publish: boolean) => ({ ok: true as const, state: { ...initial, revision: 1, draft, published: publish ? draft : null } }))
  act(() => root.render(<WebsiteEditorShell host="hearts.example" brandName="Hearts" author="Owner Person" initial={structuredClone(initial)} config={config} live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }} origin="https://frequency.example" onSave={onSave} />))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const save = async () => { const b = Array.from(node.querySelectorAll('button')).find((x) => x.textContent === 'Save draft' || x.getAttribute('aria-label') === 'Save draft' || x.querySelector('span')?.textContent === 'Save draft'); await act(async () => { b!.click(); await Promise.resolve() }) }
  return { node, onSave, save }
}

it('adds a named About page without replacing Home or publishing the draft', async () => {
  const { node, onSave, save } = mount()
  function click(label: string, scope: Element = node) {
    const button = Array.from(scope.querySelectorAll('button')).find((b) =>
      b.textContent?.trim().startsWith(label) || b.getAttribute('aria-label') === label)
    expect(button, label).toBeDefined()
    act(() => button!.click())
  }
  click('Pages')
  click('+ New page')
  const input = Array.from(node.querySelectorAll('label')).find(l => l.textContent?.includes('Page name'))!.querySelector('input')!
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Our Teachers')
  act(() => { input.dispatchEvent(new Event('input', { bubbles: true })) })
  click('About', node.querySelector('[role=dialog]')!)
  await save()
  const [, draft, publish] = onSave.mock.calls.at(-1)!
  expect(publish).toBe(false)
  expect(draft.pages.map(p => p.slug)).toEqual(['home', 'our-teachers'])
  expect(draft.pages[1].doc.content.map(b => b.type)).toEqual(['EditorialSection', 'SpaceContact'])
  expect(draft.pages[1].doc.content[0].props.title).toBe('Our Teachers')
})
