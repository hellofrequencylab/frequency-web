import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { HOLE_BELOW, classesOf, compareToBaseline, coverageOf, holeId, hooksOf, inlineCss, selectorClasses, selectorHooks } from './coverage'
import { realContentProps } from './fixture'

describe('real-content fixture', () => {
  const comp = {
    defaultProps: { heading: '', items: [], tone: 'ink' },
    fields: {
      heading: { type: 'text' },
      body: { type: 'textarea' },
      tone: { type: 'select', options: [{ value: 'surface' }, { value: 'ink' }] },
      align: { type: 'radio', options: [{ value: 'left' }] },
      image: { type: 'custom' },
      items: { type: 'array', arrayFields: { label: { type: 'text' }, href: { type: 'text' } } },
    },
  }

  it('fills empty fields and keeps what the block already ships', () => {
    const p = realContentProps(comp, 'b-1') as { heading: string; body: string; tone: string; align: string; image: string; items: { href: string }[]; id: string }
    expect(p.heading).toMatch(/\S/)
    expect(p.body.length).toBeGreaterThan(20)
    expect(p.tone).toBe('ink')
    expect(p.align).toBe('left')
    expect(p.image).toMatch(/^data:image\/svg/)
    expect(p.items).toHaveLength(3)
    expect(p.items[0].href).toBe('/')
    expect(p.id).toBe('b-1')
  })

  it('is deterministic', () => {
    expect(realContentProps(comp, 'x')).toEqual(realContentProps(comp, 'x'))
  })
})

describe('coverage', () => {
  it('reads selector classes and ignores comments, strings and urls', () => {
    const css = `/* .gone */ .a-b:hover, .c > .d{background:url("x.svg");content:".nope";margin:0.5rem}`
    expect([...selectorClasses(css)].sort()).toEqual(['a-b', 'c', 'd'])
  })

  it('scores the share of themed classes a theme styles', () => {
    const themed = new Set(['a', 'b', 'c', 'd'])
    expect(coverageOf(classesOf('<p class="a b tw-x"><i class="c"></i></p>'), themed, new Set(['a', 'c']))).toBe(0.67)
    expect(coverageOf(['tw-x'], themed, new Set())).toBeNull()
  })

  it('lists added and fixed holes against a baseline', () => {
    expect(compareToBaseline(['A@x', 'B@x'], ['B@x', holeId('C', 'y')])).toEqual({ added: ['C@y'], fixed: ['A@x'] })
  })
})

describe('hole baseline', () => {
  const file = JSON.parse(readFileSync('docs/theme-cohesion-baseline.json', 'utf8')) as { holeBelow: number; holes: string[] }

  it('records the bar it was measured at and a sorted list of unique holes', () => {
    expect(file.holeBelow).toBe(HOLE_BELOW)
    expect(file.holes.length).toBeGreaterThan(0)
    expect(file.holes).toEqual([...new Set(file.holes)].sort())
    expect(file.holes.every((h) => /^[A-Za-z0-9]+@[a-z-]+$/.test(h))).toBe(true)
  })
})

// LIVE-3098: the harness reads the registries and the sheets the live site sends, and measures what the browser drew.
describe('audit themes come from the registry', () => {
  it('renders every site theme the renderer knows, each with the skin sheet the live site sends', async () => {
    const { AUDIT_THEMES } = await import('./themes')
    const { SITE_THEME_DEFS } = await import('@/lib/theme/site-style')
    const { SITE_SKIN_NAMES } = await import('@/components/sites/site-skin-css')
    expect(AUDIT_THEMES.map((t) => t.id)).toEqual(SITE_THEME_DEFS.map((t) => t.id))
    for (const t of AUDIT_THEMES) if (t.skin) expect(SITE_SKIN_NAMES, t.id).toContain(t.skin)
    expect(AUDIT_THEMES.find((t) => t.id === 'bold')?.skin).toBe('menswork')
    expect(AUDIT_THEMES.find((t) => t.id === 'frequency')?.skin).toBeNull()
    expect(AUDIT_THEMES.find((t) => t.id === 'daniel-tyack')).toMatchObject({ skin: null, offered: false })
    expect(readFileSync('scripts/theme-audit/render.audit.tsx', 'utf8')).not.toMatch(/const THEMES = \[/)
  })
})

describe('attribute and inline hooks', () => {
  it('reads attribute selectors as hooks, not only classes', () => {
    const hooks = selectorHooks('[data-role="hero"] [data-part=title]{color:red} .a[data-featured]{x:y} /* [data-gone] */')
    expect([...hooks].sort()).toEqual(['@data-featured', '@data-part=title', '@data-role=hero', 'a'])
  })
  it('offers a tree\'s data attributes as hooks and reads its inline sheets', () => {
    const html = '<div class="x" data-role="hero"><style>.y{a:b}</style><p data-part="title">t</p></div>'
    expect(hooksOf(html).sort()).toEqual(['@data-part', '@data-part=title', '@data-role', '@data-role=hero', 'x'])
    expect(inlineCss(html)).toBe('.y{a:b}')
  })
})

describe('rendered findings', () => {
  it('lists every finding once and counts them per theme', async () => {
    const { findingIds, summarize } = await import('../../scripts/theme-audit/measure.mjs')
    const rendered = { 390: { bold: { A: { h: 10, issues: [{ kind: 'overflow', detail: '' }] }, B: { h: 0, issues: [{ kind: 'empty', detail: '' }, { kind: 'unstyled', detail: '' }] } } } }
    expect(findingIds(rendered)).toEqual(['A@bold@390 overflow', 'B@bold@390 empty', 'B@bold@390 unstyled'])
    expect(summarize(rendered).bold).toMatchObject({ total: 3, blocks: 2, overflow: 1, empty: 1, unstyled: 1 })
  })
})

describe('blocks empty on every theme', () => {
  it('are a fixture limit, not a theme finding', async () => {
    const { fixtureEmpty } = await import('../../scripts/theme-audit/measure.mjs')
    const e = { kind: 'empty', detail: '' }
    const rendered = { 390: { a: { X: { h: 0, issues: [e] }, Y: { h: 0, issues: [e] } }, b: { X: { h: 0, issues: [e] }, Y: { h: 9, issues: [] } } } }
    expect(fixtureEmpty(rendered)).toEqual(['X'])
    expect(rendered[390].a.X.issues).toEqual([])
    expect(rendered[390].a.Y.issues).toEqual([e])
  })
})
