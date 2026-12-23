// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { SuiteQuick } from './suite-quick'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const set = (el: HTMLInputElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})

it('adds a team meeting at the time typed, from a month day that carried none (LIVE-4614)', async () => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const add = vi.fn(async () => null)
  act(() => root.render(<SuiteQuick day="2026-10-30" startMin={null} x={10} y={10} box={{ width: 1000, height: 800 }} onAdd={add} onMore={() => {}} onClose={() => {}} />))
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement
  set(host.querySelector('input') as HTMLInputElement, 'Weekly')
  expect(host.querySelector('input[type="time"]')).toBeNull()
  act(() => button('Team meeting').click())
  set(host.querySelector('input[type="time"]') as HTMLInputElement, '14:30')
  await act(async () => button('Add').click())
  expect(add).toHaveBeenCalledWith({ kind: 'meeting', title: 'Weekly', day: '2026-10-30', startMin: 870 })
  act(() => root.unmount())
})
