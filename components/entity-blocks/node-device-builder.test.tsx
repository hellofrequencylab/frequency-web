// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout: vi.fn() }))
vi.mock('@/app/(main)/settings/rail-getters', () => ({ getMemberLayoutRailData: vi.fn() }))
vi.mock('@/app/(main)/spaces/[slug]/manage/rail-getters', () => ({ getSpaceLayoutRailData: vi.fn() }))
import { NodePageBuilder } from './node-page-builder'
import { LiveNodeGrid } from './live-node-grid'
import { NodeLayoutProvider, useNodeLayout } from './node-layout-store'
import type { BuilderRailData } from './profile-page-builder'
import { upgradeLayout, type NodeLayout } from '@/lib/entity-blocks/node-tree'
import { setNodeDeviceField } from '@/lib/builder/node-device-edit'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E5D. The Space page builder's device switcher, the page beside it, and the notes. The switcher shows
// only when the rail data says SPACE_PAGE_DEVICE_OVERRIDES is on.

const HEAD = 'nhead000001'
const doc = (): NodeLayout =>
  upgradeLayout({
    rows: [{ id: 'r1', columns: 1, cells: [[{ nid: HEAD, type: 'heading', content: { text: 'Desktop words' } }]] }],
    bench: [],
  })!
const seed = (deviceSettings: boolean): BuilderRailData => ({
  matchId: 'acme',
  rows: [],
  hidden: [],
  customized: true,
  nodeLayout: doc(),
  ...(deviceSettings ? { deviceSettings: true } : {}),
})

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
let saved: NodeLayout[]
function Probe() { const s = useNodeLayout()!; useEffect(() => { store = s }, [s]); return null }

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  saved = []
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers() })

async function mount(deviceSettings: boolean, grid: { deviceSettings?: boolean } = {}) {
  const data = seed(deviceSettings)
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={async (l) => { saved.push(l) }}>
        <Probe />
        <NodePageBuilder pageId="acme" loadRailData={async () => data} />
        <div data-page="">
          <LiveNodeGrid nodes={{}} initialLayout={doc()} spaceSlug="acme" {...grid} />
        </div>
      </NodeLayoutProvider>,
    )
  })
}
const pressed = () => [...container.querySelectorAll<HTMLButtonElement>('[data-device-switcher] button')].find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent
const deviceButton = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('[data-device-switcher] button')].find((b) => b.textContent === name)!
const pageText = () => container.querySelector('[data-page]')!.textContent ?? ''
const head = () => store.layout!.rows[0]!.cells[0]![0]!

describe('the switch is off', () => {
  it('the builder shows no device switcher and the store stays on desktop', async () => {
    await mount(false)
    expect(container.querySelector('section[aria-label="Space page builder"]')).not.toBeNull()
    expect(container.querySelector('[data-device-switcher]')).toBeNull()
    expect(store.device).toBe('desktop')
    expect(container.querySelector('[data-device-preview]')).toBeNull()
  })

  it('an owner looking at a page that has a phone setting sees desktop content only', async () => {
    const withPhone = setNodeDeviceField(doc(), HEAD, 'phone', 'text', 'Phone words')
    await act(async () => root.render(<LiveNodeGrid nodes={{}} initialLayout={withPhone} />))
    expect(container.textContent).toContain('Desktop words')
    expect(container.textContent).not.toContain('Phone words')
    expect(container.querySelector('[data-device-copy]')).toBeNull()
  })
})

describe('the switch is on', () => {
  it('shows Desktop, Tablet and Phone, on Desktop first, and says what desktop is', async () => {
    await mount(true)
    expect([...container.querySelectorAll('[data-device-switcher] button')].map((b) => b.textContent)).toEqual(['Desktop', 'Tablet', 'Phone'])
    expect(pressed()).toBe('Desktop')
    expect(container.querySelector('[data-device-switcher] [role="status"]')!.textContent).toBe('Desktop is the base. Tablet and phone use it unless you change them.')
    expect(container.querySelector('[data-device-preview]')).toBeNull()
  })

  it('Phone holds the page to a phone width and draws each block for the phone', async () => {
    await mount(true)
    await act(async () => store.edit((l) => setNodeDeviceField(l, HEAD, 'phone', 'text', 'Phone words')))
    expect(pageText()).toContain('Desktop words')
    await act(async () => deviceButton('Phone').click())
    expect(store.device).toBe('phone')
    expect(pressed()).toBe('Phone')
    const frame = container.querySelector<HTMLElement>('[data-device-preview="phone"]')!
    expect(frame.style.maxWidth).toBe('390px')
    expect(pageText()).toContain('Phone words')
    expect(pageText()).not.toContain('Desktop words')
    await act(async () => deviceButton('Tablet').click())
    expect(container.querySelector<HTMLElement>('[data-device-preview="tablet"]')!.style.maxWidth).toBe('820px')
    expect(pageText()).toContain('Desktop words')
    await act(async () => deviceButton('Desktop').click())
    expect(container.querySelector('[data-device-preview]')).toBeNull()
    expect(pageText()).toContain('Desktop words')
  })

  it('on Phone the selected block says Set for phone with a Reset to desktop, and the reset clears it', async () => {
    await mount(true)
    await act(async () => store.edit((l) => setNodeDeviceField(l, HEAD, 'phone', 'text', 'Phone words')))
    await act(async () => store.select(HEAD))
    expect(container.querySelector('[data-device-notes]')).toBeNull() // desktop shows no notes
    await act(async () => deviceButton('Phone').click())
    const note = container.querySelector('[data-device-notes="phone"] [data-breakpoint-source="text"]')!
    expect(note.getAttribute('data-source')).toBe('phone')
    expect(note.textContent).toContain('Set for phone')
    const reset = note.querySelector<HTMLButtonElement>('button')!
    expect(reset.textContent).toBe('Reset to desktop')
    await act(async () => reset.click())
    expect('responsive' in head()).toBe(false)
    expect(head().content).toEqual({ text: 'Desktop words' })
    const after = container.querySelector('[data-device-notes="phone"] [data-breakpoint-source="text"]')!
    expect(after.textContent).toContain('Inherited from desktop')
    expect(after.querySelector('button')).toBeNull()
    expect(pageText()).toContain('Desktop words')
  })

  it('on Tablet the same setting says Inherited from desktop', async () => {
    await mount(true)
    await act(async () => store.edit((l) => setNodeDeviceField(l, HEAD, 'phone', 'text', 'Phone words')))
    await act(async () => store.select(HEAD))
    await act(async () => deviceButton('Tablet').click())
    expect(container.querySelector('[data-device-notes="tablet"] [data-breakpoint-source="text"]')!.textContent).toContain('Inherited from desktop')
  })

  it('a phone edit saves through the store`s one save, with desktop content untouched', async () => {
    vi.useFakeTimers()
    await mount(true)
    await act(async () => deviceButton('Phone').click())
    await act(async () => store.edit((l) => setNodeDeviceField(l, HEAD, store.device, 'text', 'Phone words')))
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    expect(saved).toHaveLength(1)
    const node = saved[0]!.rows[0]!.cells[0]![0]!
    expect(node.content).toEqual({ text: 'Desktop words' })
    expect(node.responsive).toEqual({ phone: { text: 'Phone words' } })
  })

  it('an owner only looking at the page (not editing) gets the visitor`s per-device copies', async () => {
    const withPhone = setNodeDeviceField(doc(), HEAD, 'phone', 'text', 'Phone words')
    await act(async () => root.render(<LiveNodeGrid nodes={{}} initialLayout={withPhone} deviceSettings />))
    const copies = [...container.querySelectorAll('[data-device-copy]')]
    expect(copies.map((c) => c.getAttribute('data-device-copy'))).toEqual(['desktop tablet', 'phone'])
    expect(copies[0]!.textContent).toContain('Desktop words')
    expect(copies[1]!.textContent).toContain('Phone words')
  })

  it('a page with no device setting draws the same markup with and without deviceSettings', async () => {
    await act(async () => root.render(<LiveNodeGrid nodes={{}} initialLayout={doc()} />))
    const off = container.innerHTML
    await act(async () => root.render(<LiveNodeGrid nodes={{}} initialLayout={doc()} deviceSettings />))
    expect(container.innerHTML).toBe(off)
  })
})
