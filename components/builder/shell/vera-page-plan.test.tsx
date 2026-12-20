// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeAll, expect, it, vi } from 'vitest'
import type { Data, Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState } from '@/lib/sites/editor/state'
import { BuilderShell } from './builder-shell'

vi.mock('@/lib/theme/design', () => ({ SITE_DESIGN: 'frequency' }))
vi.mock('next/dynamic', () => ({ default: () => ({ doc, preview }: { doc: Data; preview: boolean }) => (
  <output data-canvas data-preview={preview}>{doc.content.map(b => b.type).join(',')}</output>
) }))
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
})

const types = ['RoleHero', 'RoleGallery', 'RoleCta']
const config: Config = {
  categories: { roles: { components: types } },
  components: Object.fromEntries(types.map(type => [type, { label: type, fields: {}, render: () => null }])),
}
const initial: WebsiteEditorState = { v: 1, revision: 0, published: null, versions: [], draft: { theme: 'NewWorld', pages: [
  { slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [] } },
] } }

it('reviews a new page read-only, accepts it as one draft edit, retires a later review after undo', async () => {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  const onSave = vi.fn(async () => ({ ok: true as const, state: initial }))
  const onLayout = vi.fn(async () => ({
    ok: true as const, note: 'An introduction, portfolio and invitation.', refused: [],
    changes: types.map((blockType, i) => ({ kind: 'add' as const, blockType, toPosition: i + 1 })),
  }))
  try {
    act(() => root.render(<BuilderShell host="hearts.example" brandName="Hearts" author="Owner" initial={initial}
      onLayout={onLayout} config={config} live={{ events: [], circles: [], journeys: [] }}
      links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }}
      origin="https://frequency.example" onSave={onSave} />))
    const ask = async () => {
      const input = node.querySelector<HTMLInputElement>('[data-vera-rail] input')!
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      act(() => { setter.call(input, 'Plan my gallery'); input.dispatchEvent(new Event('input', { bubbles: true })) })
      await act(async () => { input.form!.requestSubmit() })
    }
    const click = (name: string) => act(() => Array.from(node.querySelectorAll('button')).find(b => b.textContent === name || b.getAttribute('aria-label') === name)!.click())
    const canvas = () => node.querySelector('[data-canvas]')!
    expect(onLayout).not.toHaveBeenCalled()
    await ask()
    expect(onLayout).toHaveBeenCalledWith('Plan my gallery', [], expect.objectContaining({ sections: expect.arrayContaining(types.map(type => expect.objectContaining({ type }))) }))
    expect(canvas().textContent).toBe('')
    click('Preview all')
    expect(canvas().getAttribute('data-preview')).toBe('true')
    expect(canvas().textContent).toBe(types.join(','))
    expect(onSave).not.toHaveBeenCalled()
    click('Accept all')
    expect(canvas().getAttribute('data-preview')).toBe('false')
    expect(canvas().textContent).toBe(types.join(','))
    await ask()
    click('Preview all')
    click('Undo')
    expect(canvas().textContent).toBe('')
    expect(node.querySelector('[data-vera-proposal]')).toBeNull()
    expect(node.textContent).toContain('out of date')
  } finally {
    act(() => root.unmount())
    node.remove()
  }
})
