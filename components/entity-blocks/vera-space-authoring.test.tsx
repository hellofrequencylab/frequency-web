// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { NodeLayoutProvider, useNodeLayout } from './node-layout-store'
import { EntityLayoutProvider, useProfileLayout } from './profile-layout-context'
import { SpacePageBuilderSwitch } from './space-page-builder-switch'
import { buildSpaceAdditions, eventDestinations } from './vera-space-authoring-plan'
import type { BuilderRailData } from './profile-page-builder'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/spaces/acme' }))
vi.mock('@/app/(main)/spaces/[slug]/settings/profile/actions', () => ({ saveSpaceGridLayout: vi.fn() }))
vi.mock('@/app/(main)/settings/rail-getters', () => ({ getMemberLayoutRailData: vi.fn() }))
vi.mock('@/app/(main)/spaces/[slug]/manage/rail-getters', () => ({ getSpaceLayoutRailData: vi.fn() }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const seed: BuilderRailData = {
  matchId: 'acme', customized: true,
  rows: [{ id: 'r1', columns: 1, cells: [['text']] }], hidden: [], content: { text: { text: 'Original' } },
  pickerData: { events: { items: [{ id: 'e1', href: '/events/open-house', label: 'Open house' }], createHref: '', createLabel: '' } },
}
const words = { title: 'People & places', lead: 'My own voice', story: 'First\nSecond', invite: 'Meet me', button: 'Details', page: 'open-house' }
const palette = new Set(['displayHeading', 'prose', 'callout'])
const save = vi.fn(async () => ({}))
let node: NonNullable<ReturnType<typeof useNodeLayout>>
let legacy: NonNullable<ReturnType<typeof useProfileLayout>>
let root: Root, container: HTMLDivElement
function Probe() {
  const n = useNodeLayout()!, l = useProfileLayout()!
  useEffect(() => { node = n; legacy = l }, [n, l])
  return null
}

async function mount(nodes: boolean, slug = 'acme') {
  const data: BuilderRailData = nodes ? {
    ...seed,
    nodeLayout: { rows: [{ id: 'r1', columns: 1, cells: [[{ nid: 'n000001', type: 'text', content: { text: 'Original' } }]] }], bench: [] },
  } : seed
  await act(async () => {
    root.render(
      <NodeLayoutProvider save={save}>
        <EntityLayoutProvider kind="space" save={save}>
          <Probe />
          <SpacePageBuilderSwitch slug={slug} seed={data} />
        </EntityLayoutProvider>
      </NodeLayoutProvider>,
    )
  })
}

beforeEach(() => {
  save.mockClear()
  Element.prototype.scrollIntoView = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

const button = (text: string) => [...container.querySelectorAll('button')].find(b => b.textContent?.trim() === text)
async function click(text: string) {
  await act(async () => {
    button(text)!.click()
    if (text === 'Build from my words') await import('./vera-space-authoring-panel')
  })
}
async function enter(values = words) {
  await act(async () => {
    const fields = container.querySelectorAll('[data-vera-rail] input,[data-vera-rail] textarea,[data-vera-rail] select')
    expect(fields).toHaveLength(6)
    fields.forEach((field, i) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, Object.values(values)[i])
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    })
  })
}

describe.each([true, false])('Space profile authoring, node editor = %s', nodes => {
  const rows = () => nodes ? node.layout!.rows : legacy.rows
  it('keeps authoring behind the page ownership guard', async () => {
    await mount(nodes, 'other')
    expect(button('Build from my words')).toBeUndefined()
  })

  it('previews local words, cancels, checks freshness and undoes exactly the accepted additions', async () => {
    await mount(nodes)
    await click('Build from my words')
    await enter()
    for (const layout of ['Follow theme', 'Centered', 'Bold']) {
      await click(layout)
      const preview = container.querySelector('[aria-label="New blocks"]')
      expect(preview?.textContent).toContain(words.title)
      expect(preview?.textContent).toContain(words.lead)
      expect(preview?.querySelector('a')?.getAttribute('href')).toBe('/events/open-house')
      expect(rows()).toHaveLength(1)
    }
    await click('Show original')
    expect(button('Add to draft')!.disabled).toBe(true)
    await click('Bold')
    await enter({ ...words, title: 'Changed' })
    expect(button('Add to draft')!.disabled).toBe(true)
    await click('Discard')
    expect(rows()).toHaveLength(1)
    expect(save).not.toHaveBeenCalled()
    await click('Build from my words')
    await enter()
    await click('Centered')
    await click('Add row')
    expect(button('Add to draft')!.disabled).toBe(true)
    expect(container.textContent).toContain('Preview again')
    const before = rows()
    await click('Centered')
    await click('Add to draft')
    expect(rows()).toHaveLength(5)
    const style = nodes ? node.layout!.rows[2].cells[0][0].style : legacy.style.displayHeading
    expect(style?.align).toBe('center')
    const content = nodes ? node.layout!.rows[3].cells[0][0].content : legacy.content.prose
    expect(content?.text).toBe('My own voice<br><br>First<br>Second')
    await click('Add row')
    await click('Undo last change')
    expect(rows()).toHaveLength(5)
    await click('Undo last change')
    expect(rows()).toEqual(before)
    await click('Undo last change')
    expect(rows()).toHaveLength(1)
  })

  it('uses the regular Space save with the selected style and no sample copy', async () => {
    await mount(nodes)
    await click('Build from my words')
    await enter()
    await click('Bold')
    await click('Add to draft')
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)) })
    expect(save).toHaveBeenCalledTimes(1)
    const serialized = JSON.stringify(save.mock.calls)
    for (const value of ['Original', 'People &amp; places', 'My own voice', '/events/open-house', 'accent']) expect(serialized).toContain(value)
  })
})

it('rejects unavailable blocks, stale destinations, hidden work, oversized text and markup without partial edits', () => {
  const base: BuilderLayout = { rows: [], hidden: [] }
  const build = (patch = {}, draft = base, allowed = palette) => buildSpaceAdditions(draft, allowed, ['open-house'], { ...words, ...patch }, 'quiet')
  for (const patch of [{ title: '' }, { page: 'other' }, { title: '<a href="#">Click</a>' }, { invite: '&lt;b&gt;Edited&lt;/b&gt;' }, { story: 'a'.repeat(321) }]) expect(build(patch)).toHaveProperty('error')
  expect(build({}, base, new Set(['displayHeading']))).toHaveProperty('error')
  expect(build({}, { ...base, hidden: ['callout'] })).toHaveProperty('error')
  expect(build({}, { ...base, content: { prose: { text: 'Keep' } } })).toHaveProperty('error')
  expect(build({}, { ...base, rows: Array.from({ length: 23 }, (_, i) => ({ id: 'r' + i, columns: 1, cells: [[]] })) })).toHaveProperty('error')
  expect(base).toEqual({ rows: [], hidden: [] })
  expect(eventDestinations(['https://other.com', '/events/wrong?url=x', '/events/user/other'].map(href => ({ label: 'No', href })))).toEqual([])
})
