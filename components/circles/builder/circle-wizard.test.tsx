// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ push: vi.fn(), blank: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/circles/new', useRouter: () => ({ push: h.push, refresh: vi.fn() }) }))
vi.mock('@/app/(main)/circles/builder-actions', () => ({
  createBlankDraftAction: h.blank,
  createDraftFromSparkAction: vi.fn(),
  sparkPreviewAction: vi.fn(),
  extractOutlineAction: vi.fn(),
}))
vi.mock('@/lib/studio/draft-actions', () => ({ loadSparkDraftAction: async () => null, saveSparkDraftAction: async () => null, discardSparkDraftAction: async () => null }))

import { CircleWizard } from './circle-wizard'

let host: HTMLDivElement
let root: Root
const blank = () => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes('Blank Circle'))!

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  vi.clearAllMocks()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => root.render(<CircleWizard />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

describe('opening a blank Circle (LIVE-4796)', () => {
  it('says the draft is saved while its editor opens, and never makes a second one', async () => {
    h.blank.mockResolvedValue({ slug: 'new-circle', circleId: 'c' })
    await act(async () => blank().click())
    expect(host.textContent).toContain('Your draft is saved. Opening it now…')
    expect(h.push).toHaveBeenCalledWith('/circles/new-circle/edit')
    await act(async () => blank().click())
    expect(h.blank).toHaveBeenCalledTimes(1)
  })

  it('explains a dropped connection and lets them try again', async () => {
    h.blank.mockRejectedValue(new TypeError('Failed to fetch'))
    await act(async () => blank().click())
    expect(host.textContent).toContain('We could not reach Frequency.')
    expect(blank().hasAttribute('disabled')).toBe(false)
  })
})
