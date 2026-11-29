// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout: vi.fn() }))
import { NodeSpaceCanvasEditor, SpaceCanvasEditor } from './space-canvas-editor'
import { NodeLayoutProvider, useNodeLayout } from '@/components/entity-blocks/node-layout-store'
import { EntityLayoutProvider } from '@/components/entity-blocks/profile-layout-context'
import { upgradeLayout, type NodeLayout } from '@/lib/entity-blocks/node-tree'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E5D. The two-pane Space page editor: a device switcher over the canvas, the canvas held to the
// device's width, a rail field edited on Phone written for the phone only, and the notes with their reset.

const CALLOUT = 'ncallout001'
const doc = (): NodeLayout =>
  upgradeLayout({
    rows: [{ id: 'r1', columns: 1, cells: [[{ nid: CALLOUT, type: 'callout', content: { title: 'Desktop title', buttonLabel: 'Join', buttonUrl: 'https://example.com/a' } }]] }],
    bench: [],
  })!

let root: Root, container: HTMLDivElement
let store: NonNullable<ReturnType<typeof useNodeLayout>>
function Probe() { const s = useNodeLayout()!; useEffect(() => { store = s }, [s]); return null }

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  globalThis.ResizeObserver = class { constructor(_callback?: unknown) {} observe() {} disconnect() {} unobserve() {} } as never
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

async function mount(deviceSettings: boolean) {
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={async () => ({})}>
        <Probe />
        <NodeSpaceCanvasEditor loomScope="acme" deviceSettings={deviceSettings} />
      </NodeLayoutProvider>,
    )
  })
  await act(async () => store.seed(doc()))
}
const deviceButton = (name: string) => [...container.querySelectorAll<HTMLButtonElement>('[data-device-switcher] button')].find((b) => b.textContent === name)!
const node = () => store.layout!.rows[0]!.cells[0]![0]!
const openTile = async () => act(async () => container.querySelector<HTMLButtonElement>('li button[aria-current]')!.click())
// The Button link field of a Callout: a rail field (a URL is not edited on the canvas).
const link = () => container.querySelector<HTMLInputElement>('li input[placeholder^="https:// (leave blank"]')
function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('the two-pane editor', () => {
  it('switch off: no device switcher, and the canvas is not framed', async () => {
    await mount(false)
    expect(container.querySelector('[data-device-switcher]')).toBeNull()
    expect(container.querySelector('[data-device-preview]')).toBeNull()
  })

  it('the type-keyed editor never shows a device switcher', async () => {
    await act(async () => {
      root.render(
        <EntityLayoutProvider kind="space" save={async () => ({})}>
          <SpaceCanvasEditor loomScope="acme" />
        </EntityLayoutProvider>,
      )
    })
    expect(container.querySelector('[data-device-switcher]')).toBeNull()
  })

  it('switch on: Phone frames the canvas at 390px and Desktop removes the frame', async () => {
    await mount(true)
    expect(container.querySelector('[data-device-preview]')).toBeNull()
    await act(async () => deviceButton('Phone').click())
    expect(container.querySelector<HTMLElement>('[aria-label="Page canvas"] [data-device-preview="phone"]')!.style.maxWidth).toBe('390px')
    await act(async () => deviceButton('Desktop').click())
    expect(container.querySelector('[data-device-preview]')).toBeNull()
  })

  it('a rail field edited on Phone is stored for the phone only, noted, and resets to desktop', async () => {
    await mount(true)
    await act(async () => deviceButton('Phone').click())
    await openTile()
    const input = link()
    expect(input, 'the Button link field in the rail').not.toBeNull()
    expect(input!.value).toBe('https://example.com/a')
    await act(async () => type(input!, 'https://example.com/phone'))
    expect(node().content).toEqual({ title: 'Desktop title', buttonLabel: 'Join', buttonUrl: 'https://example.com/a' })
    expect(node().responsive).toEqual({ phone: { buttonUrl: 'https://example.com/phone' } })

    const note = container.querySelector('[data-device-notes="phone"] [data-breakpoint-source="buttonUrl"]')!
    expect(note.textContent).toContain('Set for phone')
    expect(container.querySelector('[data-device-notes="phone"] [data-breakpoint-source="title"]')!.textContent).toContain('Inherited from desktop')
    await act(async () => note.querySelector<HTMLButtonElement>('button[aria-label="Reset Button link to desktop"]')!.click())
    expect('responsive' in node()).toBe(false)
    expect(link()!.value).toBe('https://example.com/a')
  })

  it('the same field edited on Desktop writes the block`s own content, as before', async () => {
    await mount(true)
    await openTile()
    expect(container.querySelector('[data-device-notes]')).toBeNull()
    await act(async () => type(link()!, 'https://example.com/b'))
    expect(node().content).toEqual({ title: 'Desktop title', buttonLabel: 'Join', buttonUrl: 'https://example.com/b' })
    expect('responsive' in node()).toBe(false)
  })
})
