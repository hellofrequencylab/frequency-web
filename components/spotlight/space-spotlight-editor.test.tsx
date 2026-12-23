// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/app/(main)/spaces/[slug]/manage/spotlight/actions', () => ({
  connectSpotlightDomain: vi.fn(),
  saveSpaceSpotlightLayout: vi.fn(async () => ({})),
  setSpaceSpotlightPublished: vi.fn(),
  setSpaceSpotlightLook: vi.fn(async () => ({})),
}))
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout: vi.fn() }))
vi.mock('@/app/(main)/settings/rail-getters', () => ({ getMemberLayoutRailData: vi.fn() }))
vi.mock('@/app/(main)/spaces/[slug]/manage/rail-getters', () => ({ getSpaceLayoutRailData: vi.fn() }))
import { SpaceSpotlightEditor } from './space-spotlight-editor'
import type { BuilderRailData } from '@/components/entity-blocks/profile-page-builder'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// E0 task 12b. The Spotlight editor runs on the node store only when the server page hands it a node layout
// (render_path_spotlight on); without one it is the legacy builder, unchanged.

const rows = [{ id: 'r0', columns: 1 as const, cells: [['links']] }]
const legacySeed: BuilderRailData = { matchId: 'acme', rows, hidden: [], content: {}, customized: true }
const nodeSeed: BuilderRailData = {
  ...legacySeed,
  nodeLayout: upgradeLayout({ rows, hidden: [], content: {}, style: {} })!,
}

let root: Root, container: HTMLDivElement
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn()
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

type Looks = { options: { look: string; label: string; blurb: string }[]; current: string }
async function mount(seed: BuilderRailData, looks?: Looks) {
  await act(async () => {
    root.render(<SpaceSpotlightEditor slug="acme" seed={seed} initialPublished={false} readOnly={false} looks={looks} />)
  })
}

describe('SpaceSpotlightEditor', () => {
  it('runs the node list builder when the page passes a node layout', async () => {
    await mount(nodeSeed)
    expect(container.querySelector('section[aria-label="Spotlight builder"]')).not.toBeNull()
    expect(container.querySelector('button[aria-label="Edit Links"]')).not.toBeNull()
  })

  it('keeps the legacy builder when there is no node layout', async () => {
    await mount(legacySeed)
    expect(container.querySelector('section[aria-label="Spotlight builder"]')).toBeNull()
    expect(container.querySelector('button[aria-label="Edit Links"]')).not.toBeNull()
  })

  // LIVE-3664: the Layout tab picks a layout only. No theme row, ever; the Spotlight wears the Space's theme.
  const openLayoutTab = async () => {
    const tab = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Layout')
    await act(async () => tab!.click())
  }

  it('offers layouts and presses the current one, with no theme row', async () => {
    await mount(legacySeed, { options: [{ look: 'stack', label: 'Stack', blurb: 'Every way in, stacked' }, { look: 'story', label: 'Story', blurb: 'One photo' }], current: 'story' })
    await openLayoutTab()
    expect(container.querySelector('section[aria-label="Theme"]')).toBeNull()
    const row = container.querySelector('section[aria-label="Look"]')
    const pressed = [...row!.querySelectorAll('button')].filter((b) => b.getAttribute('aria-pressed') === 'true')
    expect(pressed.map((b) => b.querySelector('span')?.textContent)).toEqual(['Story'])
  })

  it('says the Spotlight wears the Space theme when the theme has no layouts', async () => {
    await mount(legacySeed)
    await openLayoutTab()
    expect(container.querySelector('section[aria-label="Theme"]')).toBeNull()
    expect(container.textContent).toContain("Your Spotlight wears your Space's theme")
  })

  // A staff previewer gets no builder seed (the page reads it for managers only). The Page tab was blank.
  it('says why there is no builder when the page is opened read-only, and still shows the preview', async () => {
    await act(async () => {
      root.render(<SpaceSpotlightEditor slug="acme" seed={null} initialPublished readOnly />)
    })
    expect(container.querySelector('button[aria-label="Edit Links"]')).toBeNull()
    expect(container.textContent).toContain('You are viewing this Spotlight. Only people who manage this Space can change it.')
    expect(container.querySelector('section[aria-label="Preview"]')).not.toBeNull()
  })
})
