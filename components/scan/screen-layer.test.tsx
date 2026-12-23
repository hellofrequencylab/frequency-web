// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ScreenLayer } from './screen-layer'

it('lifts the camera screen out of the page column to the kit root (LIVE-4733)', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  document.body.innerHTML = '<div data-kit="members"><header></header><main></main></div>'
  const main = document.querySelector('main')!
  const root = createRoot(main)
  await act(async () => root.render(<ScreenLayer><p>camera</p></ScreenLayer>))
  expect(main.textContent).toBe('')
  expect(document.querySelector('[data-kit="members"] > div')?.textContent).toBe('camera')
  await act(async () => root.unmount())
  expect(document.body.textContent).toBe('')
  vi.unstubAllGlobals()
})
