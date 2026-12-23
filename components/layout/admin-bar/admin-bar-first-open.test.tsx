// @vitest-environment jsdom
import { act, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const at = vi.hoisted(() => ({ path: '/events/walk', desktop: false }))
const model = vi.hoisted(() => ({ hasContent: true, pageGroup: null, searchApps: [], lockedApps: [], bank: [], hub: null, sections: [] }))
vi.mock('@/components/layout/settings-panel', () => ({ useSettingsPanel: () => model, useIsDesktop: () => at.desktop }))
vi.mock('next/navigation', () => ({ usePathname: () => at.path }))
vi.mock('./admin-bar-body', () => ({ AdminBarBody: () => <p>Event settings</p> }))
import { AdminBar } from './admin-bar'

let cleanup: (() => void) | undefined
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} })
  HTMLElement.prototype.scrollTo = vi.fn()
  localStorage.clear()
  sessionStorage.clear()
  at.path = '/events/walk'
  at.desktop = false
})
afterEach(() => { cleanup?.(); cleanup = undefined })

/** The lazy bridge replays the first click once, from the bar's own mount effect. */
function firstClick() {
  const node = document.createElement('div')
  document.body.append(node)
  const root = createRoot(node)
  let replayed = false
  const onListening = () => {
    if (replayed) return
    replayed = true
    window.dispatchEvent(new CustomEvent('open-admin-bar', { detail: {} }))
  }
  const render = () => act(() => root.render(<StrictMode><AdminBar onListening={onListening} /></StrictMode>))
  cleanup = () => { act(() => root.unmount()); node.remove() }
  render()
  return render
}
const shown = () => document.body.textContent?.includes('Event settings')

it('stays open after the first click even when mount effects run twice', () => {
  firstClick()
  expect(shown()).toBe(true)
})

it('still closes the phone sheet when the page changes', () => {
  const render = firstClick()
  at.path = '/events'
  render()
  expect(shown()).toBe(false)
})
