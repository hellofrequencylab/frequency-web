// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-4636: the website builder mounts the same coach through its own server action (`ask`). With `ask` given the
// canvas action is never called, the creation moment still asks once by itself, and Ask Vera goes the same way.
const state = vi.hoisted(() => ({
  canvas: vi.fn(async () => null),
  website: vi.fn(async () => ({ source: 'fallback' as const, blockType: 'Hero', questions: [{ field: 'title', label: 'Headline', questionId: 'audience', question: 'Who is this for?' }] })),
}))
vi.mock('@/app/(main)/pages/canvas/actions', () => ({ askVeraAboutCanvasBlock: state.canvas }))
vi.mock('@/components/analytics/track-provider', () => ({ trackClient: vi.fn() }))
import { VeraBlockCoach } from './vera-block-coach'

let root: Root
let container: HTMLDivElement
afterEach(() => { act(() => root?.unmount()); container?.remove(); state.canvas.mockClear(); state.website.mockClear() })

it('asks through the surface action it is handed, never the canvas one', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => root.render(<VeraBlockCoach title="Hero" values={{ title: 'Your headline here' }} fresh ask={state.website} />))
  expect(state.website).toHaveBeenCalledWith({ trigger: 'block-created', values: { title: 'Your headline here' } })
  expect(container.textContent).toContain('Who is this for?')
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Ask Vera')!
  await act(async () => { button.click() })
  expect(state.website).toHaveBeenLastCalledWith({ trigger: 'asked', values: { title: 'Your headline here' } })
  expect(state.canvas).not.toHaveBeenCalled()
})
