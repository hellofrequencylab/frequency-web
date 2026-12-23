// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import type { WebsiteEditorState, WebsiteSnapshot } from '@/lib/sites/editor/state'

// LIVE-4814, the new builder. An edit made while a save was on its way was not saved until the next edit.

vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@/app/themes/active/editor-shell', () => ({}))
vi.mock('@/components/builder/vera/vera-rail', () => ({ VeraRail: () => null }))
vi.mock('@/components/builder/tune/tune-rail', () => ({
  TuneRail: ({ onChange }: { onChange: (key: string, value: unknown) => void }) => (
    <><button onClick={() => onChange('title', 'First')}>Edit one</button><button onClick={() => onChange('title', 'Second')}>Edit two</button></>
  ),
}))
const { BuilderShell } = await import('./builder-shell')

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
const mounted: (() => void)[] = []
afterEach(() => { mounted.splice(0).forEach((undo) => undo()); vi.useRealTimers() })

function mount() {
  vi.useFakeTimers()
  const answers: ((value: unknown) => void)[] = []
  const onSave = vi.fn((_revision: number, _draft: WebsiteSnapshot, _publish?: boolean) => new Promise((resolve) => { answers.push(resolve) }))
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  act(() => root.render(
    <BuilderShell host="hearts.example" brandName="Hearts" author="Owner" initial={structuredClone(initial)} config={config}
      live={{ events: [], circles: [], journeys: [] }} links={{ origin: 'https://frequency.example', slug: 'hearts', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }}
      origin="https://frequency.example" onSave={onSave as never} />,
  ))
  mounted.push(() => { act(() => root.unmount()); node.remove() })
  act(() => { (node.querySelector('[data-spine-id="hero"]')?.querySelector('button') ?? node.querySelector<HTMLElement>('[data-spine-id="hero"]'))!.click() })
  const click = (label: string) => act(() => { [...node.querySelectorAll('button')].find((b) => b.textContent === label)!.click() })
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
  const answer = (index: number, failed = false) => act(async () => {
    const [revision, draft] = onSave.mock.calls[index]
    answers[index](failed ? { ok: false, error: 'No' } : { ok: true, state: { ...initial, revision: revision + 1, draft } })
    await Promise.resolve()
  })
  return { onSave, click, wait, answer }
}

it('saves the later edit in its turn, on the revision the first save returned', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(1000)
  ui.click('Edit two'); await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
  await ui.answer(0)
  expect(ui.onSave).toHaveBeenCalledTimes(2)
  expect(ui.onSave.mock.calls[1][0]).toBe(1)
  expect(ui.onSave.mock.calls[1][1].pages[0].doc.content[0].props.title).toBe('Second')
})

it('drops what was waiting when the save fails', async () => {
  const ui = mount()
  ui.click('Edit one'); await ui.wait(1000)
  ui.click('Edit two'); await ui.wait(1000)
  await ui.answer(0, true); await ui.wait(5000)
  expect(ui.onSave).toHaveBeenCalledTimes(1)
})
