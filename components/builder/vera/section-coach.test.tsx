// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Config } from '@/lib/page-editor/types'
import { TuneRail } from '../tune/tune-rail'

let root: Root
let node: HTMLDivElement
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})
afterEach(() => { act(() => root.unmount()); node.remove() })

const config: Config = { components: { StoryBlock: {
  fields: { body: { type: 'textarea' }, url: { type: 'text' }, email: { type: 'text' } },
  render: () => null,
} } }
const onChange = vi.fn()
function render(body: string, ask?: React.ComponentProps<typeof TuneRail>['onPropose']) {
  act(() => root.render(<TuneRail type="StoryBlock" props={{ body, url: 'private-link', email: 'private-contact' }}
    onChange={onChange} config={config} onPropose={ask} />))
}
function button() { return node.querySelector<HTMLButtonElement>('[data-tune-key="body"] button')! }
const reply = { ok: true as const, promptIds: ['clarity' as const], text: 'Invented answer' }
it('only submits the requested passage and displays reviewed questions with no save or Apply action', async () => {
  const ask = vi.fn(async () => reply)
  render('Story')
  expect(button()).toBeNull()
  render('Story', ask)
  expect(node.querySelectorAll('button')).toHaveLength(1)
  expect(ask).not.toHaveBeenCalled()
  await act(async () => button().click())
  expect(ask).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'Story')
  expect(node.textContent).toContain('Which sentence could you simplify')
  expect(node.textContent).not.toContain('Invented answer')
  expect(node.textContent).not.toContain('Apply')
  expect(onChange).not.toHaveBeenCalled()
  render('Edited', ask)
  expect(node.textContent).not.toContain('Which sentence could you simplify')
})
it('offers starter questions offline on blank fields and discards a late reply after an edit', async () => {
  let finish!: (value: typeof reply) => void
  const ask = vi.fn(() => new Promise<typeof reply>(resolve => { finish = resolve }))
  render('Story', ask)
  act(() => button().click())
  expect(button().disabled).toBe(true)
  render('', ask)
  await act(async () => button().click())
  expect(node.textContent).toContain('Who is this passage for')
  await act(async () => finish(reply))
  expect(node.textContent).toContain('Who is this passage for')
  expect(node.textContent).not.toContain('Which sentence could you simplify')
  expect(ask).toHaveBeenCalledOnce()
  expect(onChange).not.toHaveBeenCalled()
})
