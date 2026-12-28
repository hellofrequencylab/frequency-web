import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { infographicComponents, InfographicFigure, INFOGRAPHIC_BLOCK_TYPES } from './infographic'
import { INFOGRAPHIC_KINDS, envelopeFromProps, infographicSchema, missingNumbers, blockMissingNumbers, shares } from '@/lib/infographics/envelope'
import { infographicsCss, docHasInfographics } from '@/components/sites/infographics-css'
import { sectionNullNumbers } from '@/lib/sites/editor/publish-checks'
import { config } from '@/lib/page-editor/config'
import { SURFACE_CATEGORIES } from '@/lib/page-editor/palette-scope'

// ADR-1739 acceptance for the Infographic blocks (L0 + L3): every kind renders from valid JSON with no client JS, in
// the package's DOM; a null number shows the pill and holds Publish; every figure has a description and a data table.

/** The design package's own "Element library" examples (guidelines/cards/infographics.html), one per kind. */
const PACKAGE = readFileSync('design_handoff/frequency/design_handoff_element_library/guidelines/cards/infographics.html', 'utf8')
const examples = [...PACKAGE.matchAll(/data-ig="infographic" data-json='([^']+)'/g)].map((m) => JSON.parse(m[1]) as Record<string, unknown>)

const html = (props: Record<string, unknown>, kind: string) => {
  const type = `Infographic${kind[0].toUpperCase()}${kind.slice(1)}`
  return renderToStaticMarkup(<>{infographicComponents[type].render(props)}</>)
}

/** The package's JSON in the editor's props shape (comparison cells and columns are one per line, indexes count from 1). */
function asProps(ex: Record<string, unknown>): Record<string, unknown> {
  const items = (ex.items as Record<string, unknown>[]).map((i) => ({
    ...i,
    date: i.date ?? i.time,
    values: Array.isArray(i.values) ? i.values.map((v) => (v === true ? 'yes' : v === false ? 'no' : String(v))).join('\n') : undefined,
  }))
  return { ...ex, items, columns: Array.isArray(ex.columns) ? (ex.columns as string[]).join('\n') : undefined, highlight: typeof ex.highlight === 'number' ? String(ex.highlight + 1) : undefined }
}

describe('Infographic blocks', () => {
  it('ships one block per kind, offered on website pages only', () => {
    expect(INFOGRAPHIC_BLOCK_TYPES).toHaveLength(10)
    for (const type of INFOGRAPHIC_BLOCK_TYPES) expect(config.components[type]).toBeDefined()
    expect(config.categories?.infographics?.components).toEqual(INFOGRAPHIC_BLOCK_TYPES)
    expect(SURFACE_CATEGORIES.website).toContain('infographics')
    expect(SURFACE_CATEGORIES.marketing).not.toContain('infographics')
  })

  it('renders every package example in the package DOM, server side', () => {
    expect(examples.map((e) => e.kind).sort()).toEqual([...INFOGRAPHIC_KINDS].sort())
    const classOf: Record<string, string> = { stats: 'ig-k-stats', iconList: 'ig-k-list', steps: 'ig-path', timeline: 'ig-k-time', comparison: 'ig-k-cmp', bar: 'ig-k-bar', donut: 'ig-k-donut', meter: 'ig-k-meter', pictogram: 'ig-k-pic', quote: 'ig-k-quote' }
    for (const ex of examples) {
      const kind = ex.kind as string
      const out = html(asProps(ex), kind)
      expect(out).toContain('data-ig="infographic"')
      expect(out).toContain('class="ig-fig"')
      expect(out).toContain(`class="${classOf[kind]}`)
      expect(out).toContain('<div class="ig-fig-v" data-el="items" aria-hidden="true">')
      expect(out).toContain('<details class="ig-data"><summary>See the data</summary>')
      expect(out).toContain('class="ig-sr"')
      expect(out).not.toContain('<script')
      if (ex.source) expect(out).toContain(`Source: ${ex.source as string}`)
    }
  })

  it('draws a null number as the pill and blocks publish', () => {
    const stats = examples.find((e) => e.kind === 'stats')!
    const out = html(asProps(stats), 'stats')
    expect(out).toContain('<span class="ig-need">needs a number</span>')
    expect(out).toContain('Publish blocked: fill every number')
    expect(sectionNullNumbers({ type: 'InfographicStats', props: asProps(stats) })).toBe(1)
    const meter = examples.find((e) => e.kind === 'meter')!
    expect(blockMissingNumbers({ type: 'InfographicMeter', props: asProps(meter) })).toBe(1)
  })

  it('says "needs a source" when there is none, and never invents a figure in a starting point', () => {
    for (const type of INFOGRAPHIC_BLOCK_TYPES) {
      const def = infographicComponents[type]
      const out = renderToStaticMarkup(<>{def.render(def.defaultProps)}</>)
      expect(out).toContain('needs a source')
      const kind = INFOGRAPHIC_KINDS.find((k) => type.endsWith(k[0].toUpperCase() + k.slice(1)))!
      const env = envelopeFromProps(kind, def.defaultProps ?? {})
      // Every number a starting point holds is empty (pictogram's "out of 10" is the scale, not a figure).
      if (['stats', 'bar', 'donut', 'meter', 'pictogram'].includes(kind)) expect(missingNumbers(env)).toBeGreaterThan(0)
    }
  })

  it('keeps the envelope typed and the numbers nullable', () => {
    expect(infographicSchema.safeParse({ kind: 'stats', items: [{ value: null, label: 'Came back' }] }).success).toBe(true)
    expect(infographicSchema.safeParse({ kind: 'stats', items: [{ value: 'twelve', label: 'x' }] }).success).toBe(false)
    expect(envelopeFromProps('stats', { items: [{ value: '1,200', label: 'People' }, { value: 'about ten', label: 'Hosts' }] }).items.map((i) => (i as { value: number | null }).value)).toEqual([1200, null])
    expect(shares([142, 48, 22])).toEqual([67, 23, 10])
  })

  it('reads the description, or the data said plainly', () => {
    const out = renderToStaticMarkup(<InfographicFigure env={envelopeFromProps('bar', { title: 'Visits', source: 'Door', items: [{ label: 'Jan', value: '4' }] })} />)
    expect(out).toContain('<p class="ig-sr">Visits. Jan: 4. Source: Door</p>')
  })

  it('emits its sheet with the theme contract, no literal colour, only where a page holds one', () => {
    const css = infographicsCss('Menswork')
    expect(css).toContain('[data-house-theme="menswork"]{')
    // Literal colour only in the two data lines: the theme's contract mapping (first) and its element pack's series.
    expect(css.split('\n').filter((l) => !l.startsWith('[data-house-theme') && !l.startsWith('.ig-fig{--ig-s1:')).join('\n')).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
    expect(css).toContain('prefers-reduced-motion')
    expect(docHasInfographics({ content: [{ type: 'InfographicStats', props: {} }] })).toBe(true)
    expect(docHasInfographics({ content: [{ type: 'RoleStats', props: {} }] })).toBe(false)
  })
})
