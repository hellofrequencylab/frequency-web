// @vitest-environment jsdom
import { act, type ReactElement } from 'react'
import { hydrateRoot, type Root } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GuestStudio } from './guest-studio'
import { StaticCode } from './static-code'

vi.mock('@/app/(main)/apps/mindmap-studio/actions', () => ({ mapAction: vi.fn() }))
vi.mock('@/lib/analytics/observe', () => ({ observe: vi.fn() }))
vi.mock('@/components/mindmap-studio/board', () => ({ Board: () => null }))
vi.mock('next/link', () => ({ default: 'a' }))

let root: Root | undefined
const host = document.createElement('div')
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.append(host)
  localStorage.clear()
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = undefined
  host.remove()
  vi.unstubAllGlobals()
})

async function earlyPaste(ui: ReactElement, field: string, value: string) {
  host.innerHTML = renderToString(ui)
  const el = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(field)!
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await act(async () => {
    root = hydrateRoot(host, ui, { onRecoverableError: (err) => { throw err } })
  })
  expect(el.isConnected).toBe(true)
  expect(el.value).toBe(value)
  return el
}

it('previews an outline entered before React starts on the Paste notes door', async () => {
  await earlyPaste(<GuestStudio owner={null} start="notes" />, 'textarea', 'Book club\n  Library')
  expect(Array.from(host.querySelectorAll('h2'), h => h.textContent)).toContain('Book club')
  expect(Array.from(host.querySelectorAll('li'), li => li.textContent)).toContain('Library')
})

it.each([
  ['https://frequencylocal.com/tools', true],
  ['javascript:void(0)', false],
  ['', false],
] as const)('validates an early QR destination (%s) and responds to later edits', async (value, valid) => {
  const input = await earlyPaste(<StaticCode />, 'input[type=url]', value)
  const make = Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Make my code')!
  expect(make.disabled).toBe(!valid)
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    set.call(input, valid ? '' : 'https://example.org/events')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(make.disabled).toBe(valid)
})
