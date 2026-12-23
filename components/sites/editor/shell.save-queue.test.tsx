// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState, WebsiteSnapshot } from '@/lib/sites/editor/state'

// LIVE-4814. A save asked for while another was still on its way was dropped without a word: Publish did
// nothing, and an edit made during a slow save was not kept until the next edit.

vi.mock('next/dynamic', () => ({ default: () => (props: { onChange?: unknown }) => <div data-canvas={String(!!props)} /> }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('./inspector', () => ({
  WebsiteInspector: ({ onChange }: { onChange: (props: Record<string, unknown>) => void }) => (
    <><button onClick={() => onChange({ title: 'First' })}>Edit one</button><button onClick={() => onChange({ title: 'Second' })}>Edit two</button></>
  ),
  WebsiteChromeInspector: () => null,
}))
vi.mock('./editor.css', () => ({}))
const { WebsiteEditorShell } = await import('./shell')

const config: Config = { components: { Hero: { fields: { title: { type: 'text' } }, render: () => null } } }
const initial: WebsiteEditorState = {
  v: 1, revision: 0, published: null, versions: [],
  draft: { theme: 'Menswork', pages: [{ slug: 'home', label: 'Home', seo: { title: '', description: '' }, comments: [], doc: { root: {}, content: [{ type: 'Hero', props: { id: 'hero', title: 'Start' } }] } }] },
}
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  Element.prototype.scrollIntoView = vi.fn()
})
beforeEach(() => { vi.useFakeTimers() })
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((undo) => undo()); vi.useRealTimers() })

type Answer = (value: unknown) => void
function mount(onStyle?: () => Promise<unknown>) {
  const answers: Answer[] = []
  const onSave = vi.fn((_revision: number, _draft: WebsiteSnapshot, _publish?: boolean, _schedule?: string | null) => new Promise((resolve) => { answers.push(resolve) }))
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => root.render(
    <WebsiteEditorShell host="hearts.example" brandName="Hearts" author="Owner" initial={structuredClone(initial)} config={config}
      live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }}
      origin="https://frequency.example" onSave={onSave as never} onStyle={onStyle as never} />,
  ))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  const click = (label: string) => {
    const scope = node.querySelector('[role=dialog]') ?? node
    const button = [...scope.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)
    expect(button, label).toBeTruthy()
    act(() => button!.click())
  }
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  const answer = (index: number, failed = false) => act(async () => {
    const [revision, draft, publish] = onSave.mock.calls[index]
    answers[index](failed ? { ok: false, error: 'Could not save your website. Try again.' } : { ok: true, state: { ...initial, revision: revision + 1, draft, published: publish ? draft : null } })
    await Promise.resolve()
  })
  const title = (index: number) => onSave.mock.calls[index][1].pages[0].doc.content[0].props.title
  return { node, onSave, click, wait, answer, title }
}

it('keeps an edit made during a slow save, on the revision that save returned', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(800)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
  ui.click('Edit two'); await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
  await ui.answer(0)
  expect(ui.onSave).toHaveBeenCalledTimes(2)
  expect(ui.onSave.mock.calls[1][0]).toBe(1)
  expect(ui.title(1)).toBe('Second')
})

it('drops what was waiting when the save fails, and says so', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(800)
  ui.click('Edit two'); await ui.wait(800)
  await ui.answer(0, true); await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
  expect(ui.node.textContent).toContain('Could not save your website. Try again.')
})

it('asks again only when there is something new to save', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(800)
  ui.click('Save draft')
  await ui.answer(0); await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
})

it('publishes when asked during a slow save, with the newest edit, and an autosave never takes its place', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(800)
  ui.click('Edit two')
  act(() => { ([...ui.node.querySelectorAll('button')].find((b) => /^Publish/.test(b.getAttribute('aria-label') ?? b.textContent ?? '')))!.click() })
  act(() => { ([...ui.node.querySelectorAll('[role=dialog] button')].filter((b) => /^Publish now/.test(b.textContent ?? '')).at(-1) as HTMLButtonElement).click() })
  await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
  await ui.answer(0)
  expect(ui.onSave).toHaveBeenCalledTimes(2)
  expect(ui.onSave.mock.calls[1][2]).toBe(true)
  expect(ui.title(1)).toBe('Second')
})

it('puts a page theme back and says so when it could not be saved (LIVE-4818)', async () => {
  const ui = mount(() => Promise.reject(new TypeError('Failed to fetch')))
  const named = (text: string) => [...ui.node.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!
  await act(async () => (named('Pages') ?? ui.node.querySelector<HTMLButtonElement>('button[aria-label=Pages]')!).click())
  await act(async () => named('Page settings').click())
  const choices = () => [...ui.node.querySelectorAll<HTMLButtonElement>('[aria-label="Page theme"] button')]
  await act(async () => { choices()[1].click(); await Promise.resolve() })
  expect(ui.node.textContent).toContain('Your style was not saved.')
  expect(choices()[0].getAttribute('aria-pressed')).toBe('true')
})
