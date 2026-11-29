import { describe, it, expect, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { resolveSpaceAuthoredContent } from '@/lib/spaces/authored-content'
import { data, space, GOLDEN_DOCS } from './space-profile-modules.fixture'

// PROG-E5C: a public Space page reads a node's tablet and phone settings, only while the
// SPACE_PAGE_DEVICE_OVERRIDES switch AND the Space page node render path are both on. A document with no
// overrides renders the same bytes with the switch on as with it off.

const renderPath = vi.hoisted(() => ({ on: true, reads: 0 }))
vi.mock('@/lib/spaces/content-data', () => ({ getSpaceContentData: async () => data() }))
vi.mock('@/lib/spaces/page-doc', () => ({
  loadSpaceAuthoredContent: async (prefs: unknown, name: string) => resolveSpaceAuthoredContent(prefs, name),
}))
vi.mock('@/lib/platform-flags', () => ({
  renderPathEnabled: async () => {
    renderPath.reads += 1
    return renderPath.on
  },
}))
vi.mock('@/lib/theme/design', async (original) => ({
  ...(await original<typeof import('@/lib/theme/design')>()),
  SITE_DESIGN: 'dawn',
}))

import { SpaceProfileModules } from './space-profile-modules'
import { parseEntityLayout } from '@/lib/entity-blocks/layout'

const GOLDEN: Record<string, string> = JSON.parse(
  readFileSync('components/widgets/space-profile/space-profile-modules.golden.json', 'utf8'),
)

async function render(raw: unknown): Promise<string> {
  return renderToStaticMarkup(await SpaceProfileModules({ space: space(), grid: parseEntityLayout(raw) }))
}
const switchOn = () => vi.stubEnv('SPACE_PAGE_DEVICE_OVERRIDES', '1')

const heading = (extra: Record<string, unknown> = {}) => ({
  nid: 'nhead000001',
  type: 'heading',
  content: { text: 'Desktop words' },
  ...extra,
})
const doc = (node: object) => ({
  rows: [
    { id: 'r0', columns: 1, cells: [[node]] },
    { id: 'r1', columns: 1, cells: [[{ nid: 'ntext000001', type: 'text', content: { text: '<p>Plain block</p>' } }]] },
  ],
  bench: [],
})
const plain = doc(heading())
const phoneOnly = doc(heading({ responsive: { phone: { text: 'Phone words' } } }))
const both = doc(heading({ responsive: { phone: { text: 'Phone words' }, tablet: { text: 'Tablet words' } } }))

afterEach(() => {
  vi.unstubAllEnvs()
  renderPath.on = true
  renderPath.reads = 0
})

describe('no overrides: the switch changes nothing', () => {
  for (const [name, raw] of Object.entries(GOLDEN_DOCS)) {
    it(`golden ${name} is byte-identical with the switch on`, async () => {
      switchOn()
      expect(await render(raw)).toBe(GOLDEN[name])
    })
  }

  it('every Space document of the frozen corpus renders the same bytes on and off, with no flag read', async () => {
    const corpus = JSON.parse(readFileSync('scripts/entity-layout-corpus.json', 'utf8')) as {
      documents: { id: string; kind: string; rows: object[] }[]
    }
    const docs = corpus.documents.filter((d) => d.kind === 'space')
    expect(docs.length).toBeGreaterThan(5)
    for (const d of docs) {
      const off = await render({ rows: d.rows })
      switchOn()
      const on = await render({ rows: d.rows })
      vi.unstubAllEnvs()
      expect(on, d.id).toBe(off)
      expect(on, d.id).not.toContain('data-device-cop')
    }
    expect(renderPath.reads).toBe(0)
  })
})

describe('a document with overrides', () => {
  it('switch off: draws desktop only, the same bytes as the page without overrides', async () => {
    const html = await render(both)
    expect(html).toBe(await render(plain))
    expect(html).not.toContain('Phone words')
    expect(renderPath.reads).toBe(0)
  })

  it('switch on but the node render path off: still desktop only', async () => {
    switchOn()
    renderPath.on = false
    expect(await render(both)).toBe(await render(plain))
    expect(renderPath.reads).toBeGreaterThan(0)
  })

  it('switch on: a phone override draws two copies, one per different content, and leaves other blocks bare', async () => {
    switchOn()
    const html = await render(phoneOnly)
    expect(html.split('data-device-copy=').length - 1).toBe(2)
    expect(html).toMatch(
      /<div data-device-copy="desktop tablet" class="max-\[601px\]:hidden">(?:(?!data-device-copy).)*Desktop words/,
    )
    expect(html).toMatch(
      /<div data-device-copy="phone" class="min-\[601px\]:hidden" data-nosnippet="">(?:(?!data-device-copy).)*Phone words/,
    )
    // The block that has no overrides is drawn once, with the markup it has on the plain page.
    expect(html.split('Plain block').length - 1).toBe(1)
    const plainHtml = await render(plain)
    const tail = plainHtml.slice(plainHtml.indexOf('Plain block') - 40)
    expect(html.endsWith(tail)).toBe(true)
  })

  it('switch on: tablet and phone overrides draw three copies, and only the desktop copy may feed a snippet', async () => {
    switchOn()
    const html = await render(both)
    expect(html.split('data-device-copy=').length - 1).toBe(3)
    for (const words of ['Desktop words', 'Tablet words', 'Phone words']) expect(html.split(words).length - 1).toBe(1)
    expect(html.split('data-nosnippet').length - 1).toBe(2)
    expect(html).toContain('<div data-device-copy="desktop" class="max-[1025px]:hidden">')
  })

  it('switch on: an override equal to desktop draws one bare block', async () => {
    switchOn()
    expect(await render(doc(heading({ responsive: { phone: { text: 'Desktop words' } } })))).toBe(await render(plain))
  })
})
