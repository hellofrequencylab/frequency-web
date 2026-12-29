// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

// LIVE-656 (ADR-1674): the Elements view used to promise "generate new Elements (coming soon)", a
// control that did nothing, backed by an `aiCreate` config flag nothing read. Both are gone. These
// tests lock that the promise stays out and that the picker still renders its real options: the four
// browse views, the scope rail, the Elements grid (AI-made images only) and a pick.

// IS_REACT_ACT_ENVIRONMENT tells React this harness drives act() itself.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const loomScopes = vi.fn()
const loomScope = vi.fn()
const loomImages = vi.fn()
vi.mock('@/lib/loom/picker-actions', () => ({
  loomScopes: (...a: unknown[]) => loomScopes(...a),
  loomScope: (...a: unknown[]) => loomScope(...a),
  loomImages: (...a: unknown[]) => loomImages(...a),
  uploadLoomImage: vi.fn(),
}))
vi.mock('@/lib/loom/site-icons-client', () => ({ fetchSiteIcons: vi.fn(async () => []) }))

import { LoomPicker } from './loom-picker'
import { elementDef } from '@/lib/elements/registry'

const CONFIG = {
  tabs: { images: true, icons: true, elements: true, tags: true, spaces: true, airwaves: false },
  defaultScope: 'mine' as const,
}
const element = {
  id: 'a-1', title: 'Sunrise element', url: 'https://cdn.example/sunrise.png', alt: 'A sunrise', kind: 'image',
  generated: true, tags: ['generated'], category: null, isProtected: false,
}

let container: HTMLDivElement | null = null
let root: Root | null = null

beforeEach(() => {
  loomScopes.mockReset().mockResolvedValue({
    scopes: [{ key: 'mine', label: 'My uploads', kind: 'mine' }, { key: 'sp-1', label: 'Oak Circle', kind: 'space' }],
    config: CONFIG,
  })
  loomImages.mockReset().mockResolvedValue({ assets: [element], tags: ['generated'] })
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  container?.remove()
  root = null
  container = null
  document.body.style.overflow = ''
})

async function flush() {
  for (let i = 0; i < 5; i++) await act(async () => { await Promise.resolve() })
}

async function mount(props: Partial<Parameters<typeof LoomPicker>[0]> = {}) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(<LoomPicker open onClose={() => {}} {...props} />)
  })
  await flush()
}

function button(label: string): HTMLButtonElement {
  const b = Array.from(document.body.querySelectorAll('button')).find((x) => x.textContent?.trim() === label)
  if (!b) throw new Error(`no button "${label}"`)
  return b as HTMLButtonElement
}

describe('LoomPicker Elements view (LIVE-656)', () => {
  it('offers no "coming soon" generation control, and still lists and picks the AI-made images', async () => {
    const onSelect = vi.fn()
    await mount({ onSelect })

    // The real options: four browse views and the scope rail.
    for (const label of ['Images', 'Icons', 'Elements', 'Tags', 'My uploads', 'Oak Circle']) {
      expect(button(label)).toBeTruthy()
    }

    await act(async () => { button('Elements').click() })
    await flush()

    const text = document.body.textContent ?? ''
    expect(text).toContain('Elements are the images in this library that were made with AI.')
    expect(text).not.toMatch(/coming soon/i)
    expect(text).not.toMatch(/generate new elements/i)
    expect(Array.from(document.body.querySelectorAll('button')).some((b) => /generate/i.test(b.textContent ?? ''))).toBe(false)

    // The Elements view still asks for AI-made images only, and renders and picks them.
    expect(loomImages).toHaveBeenLastCalledWith('mine', expect.objectContaining({ generatedOnly: true, kinds: ['image', 'element'] }))
    const tile = document.body.querySelector('button[title="Sunrise element"]') as HTMLButtonElement | null
    expect(tile).toBeTruthy()
    await act(async () => { tile!.click() })
    expect(onSelect).toHaveBeenCalledWith('https://cdn.example/sunrise.png')
  })

  it('keeps the empty Elements state honest', async () => {
    loomImages.mockResolvedValue({ assets: [], tags: [] })
    await mount()
    await act(async () => { button('Elements').click() })
    await flush()
    const text = document.body.textContent ?? ''
    expect(text).toContain('No AI-created images here yet.')
    expect(text).not.toMatch(/coming soon/i)
  })
})

describe('Loom picker registry (LIVE-656)', () => {
  it('no longer registers the dead aiCreate toggle, and keeps the working ones', () => {
    const keys = (elementDef('loom-picker')?.features ?? []).map((f) => f.key)
    expect(keys).not.toContain('aiCreate')
    for (const k of ['tab.images', 'tab.icons', 'tab.elements', 'tab.tags', 'tab.spaces', 'defaultScope']) {
      expect(keys).toContain(k)
    }
  })
})

// LIVE-4870: every photo in the picker can be edited and cropped before it is used.
vi.mock('@/components/image-edit/image-editor', () => ({
  default: ({ src, applyLabel }: { src: string; applyLabel: string }) => (
    <div data-test-editor data-src={src}>{applyLabel}</div>
  ),
}))

describe('LoomPicker edit and crop (LIVE-4870)', () => {
  it('puts an Edit and crop button on a photo and opens the shared editor on the full image', async () => {
    await mount({ onSelect: vi.fn() })
    const edit = document.body.querySelector('[data-loom-edit-tile]') as HTMLButtonElement | null
    expect(edit).not.toBeNull()
    expect(edit!.getAttribute('aria-label')).toBe('Edit and crop Sunrise element')
    await act(async () => edit!.click())
    await flush()
    const editor = document.body.querySelector('[data-test-editor]')
    expect(editor?.getAttribute('data-src')).toBe('https://cdn.example/sunrise.png')
    expect(editor?.textContent).toBe('Save and use')
  })

  it('never offers editing on a protected image', async () => {
    loomImages.mockReset().mockResolvedValue({ assets: [{ ...element, isProtected: true }], tags: [] })
    await mount({ onSelect: vi.fn() })
    expect(document.body.querySelector('[data-loom-edit-tile]')).toBeNull()
  })
})

describe('LoomPicker search lifecycle', () => {
  afterEach(() => { vi.useRealTimers() })

  async function search(value: string) {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Search this library"]')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('does not run a second initial search over the Elements filter', async () => {
    vi.useFakeTimers()
    await mount()
    await act(async () => button('Elements').click())
    await act(async () => vi.advanceTimersByTimeAsync(310))
    expect(loomImages).toHaveBeenCalledTimes(2)
    expect(loomImages).toHaveBeenLastCalledWith('mine', expect.objectContaining({ generatedOnly: true }))
  })

  it('coalesces typing and uses the latest query immediately when switching Space', async () => {
    vi.useFakeTimers()
    await mount()
    await search('sun')
    await search('sunset')
    await act(async () => vi.advanceTimersByTimeAsync(299))
    expect(loomImages).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(loomImages).toHaveBeenLastCalledWith('mine', expect.objectContaining({ q: 'sunset' }))
    await search('beach')
    await act(async () => button('Oak Circle').click())
    expect(loomImages).toHaveBeenLastCalledWith('sp-1', expect.objectContaining({ q: 'beach' }))
    await act(async () => vi.advanceTimersByTimeAsync(310))
    expect(loomImages).toHaveBeenCalledTimes(3)
  })

  it('shows the new Space without waiting for older searches and ignores their results', async () => {
    let finish!: (result: { assets: (typeof element)[]; tags: string[] }) => void
    loomImages.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    await mount()
    await act(async () => button('Oak Circle').click())
    expect(document.querySelector('button[title="Sunrise element"]')).toBeTruthy()
    await act(async () => finish({ assets: [{ ...element, title: 'Personal image' }], tags: [] }))
    expect(document.querySelector('button[title="Personal image"]')).toBeNull()
    expect(document.querySelector('button[title="Sunrise element"]')).toBeTruthy()
  })

  it('cancels a pending search when the picker closes and searches once on reopen', async () => {
    vi.useFakeTimers()
    await mount()
    await search('reef')
    await act(async () => root!.render(<LoomPicker open={false} onClose={() => {}} />))
    await act(async () => vi.advanceTimersByTimeAsync(310))
    expect(loomImages).toHaveBeenCalledTimes(1)
    await act(async () => root!.render(<LoomPicker open onClose={() => {}} />))
    expect(loomImages).toHaveBeenCalledTimes(2)
    expect(loomImages).toHaveBeenLastCalledWith('mine', expect.objectContaining({ q: 'reef' }))
  })

  it('uses a new locked Space immediately, even if its settings have not arrived', async () => {
    loomScope.mockResolvedValueOnce({ scope: null, config: CONFIG })
    await mount({ scopeKey: 'sp-1' })
    let resolveScope!: () => void
    loomScope.mockReturnValueOnce(new Promise((resolve) => {
      resolveScope = () => resolve({ scope: null, config: CONFIG })
    }))
    await act(async () => root!.render(<LoomPicker open scopeKey="sp-2" onClose={() => {}} />))
    expect(loomImages).toHaveBeenLastCalledWith('sp-2', expect.anything())
    await act(async () => resolveScope())
    expect(loomImages).toHaveBeenCalledTimes(2)
  })

  it('keeps a delayed rejection from replacing the active search with an error', async () => {
    let fail!: (reason: Error) => void
    loomImages.mockReturnValueOnce(new Promise((_, reject) => { fail = reject }))
    await mount()
    await act(async () => button('Elements').click())
    await act(async () => fail(new Error('previous search failed')))
    expect(document.querySelector('button[title="Sunrise element"]')).toBeTruthy()
    expect(document.body.textContent).not.toContain('This library did not load.')
  })

  it('allows an immediate retry of a failed request without changing the tab', async () => {
    loomImages.mockRejectedValueOnce(new Error('offline'))
    await mount()
    await act(async () => button('Try again').click())
    expect(loomImages).toHaveBeenCalledTimes(2)
    expect(document.querySelector('button[title="Sunrise element"]')).toBeTruthy()
  })
})

it('keeps ordinary photos from a mixed provider out of Elements while preserving Images', async () => {
  const photo = { ...element, id: 'photo', title: 'Ordinary photograph', generated: false, tags: [] }
  loomImages.mockResolvedValue({ assets: [element, photo], tags: [] })
  await mount()
  expect(document.querySelector('button[title="Ordinary photograph"]')).toBeTruthy()
  await act(async () => { button('Elements').click() })
  await flush()
  expect(document.querySelector('button[title="Ordinary photograph"]')).toBeNull()
  expect(document.querySelector('button[title="Sunrise element"]')).toBeTruthy()
})
