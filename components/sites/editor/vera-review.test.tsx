// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState } from '@/lib/sites/editor/state'
import type { WebsiteEditorShellProps } from './shell'
import { WebsiteEditorShell } from './shell'

// Model responses and screenshot decoding can complete after the next user action.
const decode = vi.hoisted(() => vi.fn())
vi.mock('@/lib/sites/editor/vera-screenshot', () => ({
  veraImageFrom: (items: DataTransfer) => items.files[0],
  veraScreenshotFrom: decode,
}))
vi.mock('@/lib/theme/design', () => ({ SITE_DESIGN: 'frequency' }))
vi.mock('next/dynamic', () => ({ default: () => () => <div>canvas</div> }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/spaces/site-menu-editor', () => ({ SiteMenuEditor: () => null }))
vi.mock('./editor.css', () => ({}))
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) })

const config: Config = { components: {
  Hero: { label: 'Hero', fields: { title: { type: 'text' } }, render: () => null },
  About: { label: 'About', fields: { body: { type: 'textarea' } }, render: () => null },
  Contact: { label: 'Contact', fields: {}, render: () => null },
} }
const initial: WebsiteEditorState = { v: 1, revision: 0, published: null, versions: [], draft: { theme: 'Menswork', pages: [
  { slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [
    { type: 'Hero', props: { id: 'hero', title: 'My own headline' } },
    { type: 'Contact', props: { id: 'contact' } },
    { type: 'About', props: { id: 'about', body: 'My own story.' } },
  ] } },
] } }
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((cleanup) => cleanup()) })

function mount(onLayout: NonNullable<WebsiteEditorShellProps['onLayout']>) {
  const node = document.createElement('div'); document.body.append(node); const root = createRoot(node)
  const onSave = vi.fn(async (_revision: number, draft: typeof initial.draft, _publish: boolean) => ({ ok: true as const, state: { ...initial, revision: 1, draft } }))
  const onPropose = vi.fn(async () => ({ ok: true as const, promptIds: ['reader' as const] }))
  act(() => root.render(<WebsiteEditorShell host="hearts.example" brandName="Hearts" author="Owner Person" initial={structuredClone(initial)} onPropose={onPropose} onLayout={onLayout} config={config} live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }} origin="https://frequency.example" onSave={onSave} />))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const buttons = () => Array.from(node.querySelectorAll('button'))
  const click = (label: string) => { const b = buttons().find((x) => x.textContent === label || x.getAttribute('aria-label') === label); expect(b, label).toBeTruthy(); act(() => b!.click()) }
  async function ask(text: string) {
    const input = node.querySelector<HTMLInputElement>('input[aria-label="Ask Vera"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    act(() => { setter.call(input, text); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await act(async () => { input.form!.requestSubmit(); await Promise.resolve(); await Promise.resolve() })
  }
  const order = async () => { await act(async () => { click('Save draft'); await Promise.resolve() }); return onSave.mock.calls.at(-1)![1].pages[0].doc.content.map((b: { props: { id?: string } }) => b.props.id) }
  return { node, click, ask, order, onSave, onPropose }
}

const suggestion = { ok: true as const, changes: [{ kind: 'move' as const, sectionId: 'about', toPosition: 1 }], note: 'Move the story.', refused: [] }
it('retires the proposal after another edit and does not revive it on undo', async () => {
  const { node, click, ask } = mount(async () => suggestion)
  await ask('Move the story')
  expect(node.querySelector('[data-vera-layout]')).toBeTruthy()
  click('Duplicate')
  expect(node.querySelector('[data-vera-layout]')).toBeNull()
  expect(node.querySelector('section.vera')?.textContent).toMatch(/draft changed/i)
  click('Undo')
  expect(node.querySelector('[data-vera-layout]')).toBeNull()
})

it('drops an answer that arrives after the draft changed', async () => {
  let finish!: (reply: typeof suggestion) => void
  const { node, click, ask } = mount(() => new Promise<typeof suggestion>(resolve => { finish = resolve }))
  await ask('Move the story')
  click('Duplicate')
  await act(async () => finish(suggestion))
  expect(node.querySelector('[data-vera-layout]')).toBeNull()
  expect(node.querySelector('section.vera')?.textContent).toMatch(/draft changed/i)
})

function drop(node: Element) {
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.assign(event, { dataTransfer: { files: [new File(['a'], 'shot.png', { type: 'image/png' })], types: ['Files'] } })
  node.querySelector('section.vera')!.dispatchEvent(event)
}

it('ignores a slower first image and blocks submission during preparation', async () => {
  const send = vi.fn(async () => suggestion)
  const { node, ask } = mount(send)
  let finish!: () => void
  decode.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ ok: true, dataUrl: 'old' }) }))
  act(() => drop(node))
  await ask('Review this image')
  expect(send).not.toHaveBeenCalled()
  decode.mockResolvedValueOnce({ ok: true, dataUrl: 'new' })
  await act(async () => drop(node))
  await act(async () => finish())
  expect(node.querySelector('.vera-shot img')?.getAttribute('src')).toBe('new')
})

it('never sends a previous image after a failed replacement', async () => {
  const send = vi.fn<NonNullable<WebsiteEditorShellProps['onLayout']>>(async () => suggestion)
  const { node, ask } = mount(send)
  decode.mockResolvedValueOnce({ ok: true, dataUrl: 'old' }).mockResolvedValueOnce({ ok: false, error: 'Try another image.' })
  await act(async () => drop(node))
  await act(async () => drop(node))
  await ask('Review layout')
  expect(send.mock.calls[0][3]).not.toHaveProperty('screenshot')
})
