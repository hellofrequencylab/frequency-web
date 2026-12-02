// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { DrawerResizeHandle } from './drawer-resize-handle'

// The project drawer's left edge pulls it wider or narrower and the width is remembered (owner 2026-12-02:
// "make the drawer draggable to make larger / smaller").

let host: HTMLDivElement
let root: Root
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  window.localStorage.clear()
  Object.defineProperty(window, 'innerWidth', { value: 1600, configurable: true })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

function draw() {
  act(() =>
    root.render(
      <div role="dialog">
        <DrawerResizeHandle storageKey="k" />
      </div>,
    ),
  )
  return { panel: host.querySelector('[role="dialog"]') as HTMLElement, handle: host.querySelector('[data-drawer-resize]') as HTMLElement }
}

describe('DrawerResizeHandle', () => {
  it('focus: arrow keys on the focused handle widen the drawer and remember it', () => {
    const { panel, handle } = draw()
    panel.getBoundingClientRect = () => ({ width: 576 }) as DOMRect
    act(() => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    expect(panel.style.getPropertyValue('--drawer-w')).toBe('608px')
    expect(window.localStorage.getItem('k')).toBe('608')
  })

  it('opens at the remembered width, and Enter resets it to empty storage', () => {
    window.localStorage.setItem('k', '900')
    const { panel, handle } = draw()
    expect(panel.style.getPropertyValue('--drawer-w')).toBe('900px')
    act(() => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(panel.style.getPropertyValue('--drawer-w')).toBe('')
    expect(window.localStorage.getItem('k')).toBeNull()
  })

  it('rest: with nothing stored the drawer keeps its default width', () => {
    const { panel, handle } = draw()
    expect(panel.style.getPropertyValue('--drawer-w')).toBe('')
    expect(handle.getAttribute('role')).toBe('separator')
    expect(handle.tabIndex).toBe(0)
  })

  it('never goes narrower than 360px or wider than the window', () => {
    window.localStorage.setItem('k', '5000')
    const { panel } = draw()
    expect(panel.style.getPropertyValue('--drawer-w')).toBe('1552px')
  })
})
