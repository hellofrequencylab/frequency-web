// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { StudioWindow } from './studio-window'

let root: Root
let box: HTMLDivElement
afterEach(() => {
  act(() => root.unmount())
  box.remove()
})

it('leaves an animated page column, keeps the Space theme, and still closes on Escape (LIVE-4700)', () => {
  const onClose = vi.fn()
  box = document.createElement('div')
  box.style.transform = 'translateY(0)'
  box.setAttribute('data-space-theme', 'editorial')
  document.body.append(box)
  root = createRoot(box)
  act(() => root.render(<StudioWindow open onClose={onClose} ariaLabel="Edit listing"><input aria-label="Title" /></StudioWindow>))
  const dialog = document.querySelector('[role="dialog"]')!
  expect(box.contains(dialog)).toBe(false)
  expect(dialog.getAttribute('data-space-theme')).toBe('editorial')
  expect(document.body.style.overflow).toBe('hidden')
  act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(onClose).toHaveBeenCalledOnce()
})
