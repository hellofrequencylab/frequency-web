import { describe, expect, it } from 'vitest'
import type { Config, Data } from '@/lib/page-editor/types'
import { missingAltText, pinnedElements, publishChecks, readingOrderSections, sampleSections } from './publish-checks'

const config = {
  components: {
    Hero: { fields: { image: { type: 'text' }, alt: { type: 'text' }, title: { type: 'text' } } },
    Gallery: { fields: { items: { type: 'array', arrayFields: { src: { type: 'text' }, alt: { type: 'text' } } } } },
    Text: { fields: { body: { type: 'textarea' } } },
    Columns: { fields: { left: { type: 'slot' } } },
  },
} as unknown as Config

const doc = (content: unknown[]): Data => ({ root: {}, content }) as unknown as Data

describe('publish checks', () => {
  it('counts an image with an address and no alt text, in blocks, arrays and slots', () => {
    const d = doc([
      { type: 'Hero', props: { id: 'a', image: 'https://x/y.jpg', alt: '' } },
      { type: 'Hero', props: { id: 'b', image: '', alt: '' } },
      { type: 'Gallery', props: { id: 'c', items: [{ src: '/p.png', alt: 'A room' }, { src: '/q.png' }] } },
      { type: 'Columns', props: { id: 'd', left: [{ type: 'Hero', props: { id: 'e', image: '/z.jpg' } }] } },
      { type: 'Text', props: { id: 'f', body: 'hi' } },
    ])
    expect(missingAltText(d, config)).toBe(3)
  })

  it('reads the design words when every check passes, and names what is missing', () => {
    const ok = publishChecks([{ label: 'Home', doc: doc([]), seo: { title: 'Home', description: 'Welcome' } }], config)
    expect(ok).toEqual([
      { ok: true, text: 'Every image has alt text' },
      { ok: true, text: 'Page title and description set' },
    ])
    const bad = publishChecks([{ label: 'Visit', doc: doc([{ type: 'Hero', props: { image: '/a.jpg' } }]), seo: { title: '', description: '' } }], config)
    expect(bad.map((c) => c.ok)).toEqual([false, false])
    expect(bad[1].text).toContain('Visit')
  })

  it('warns once about sample sections from a starter kit, nested ones included, and stays quiet without them', () => {
    const d = doc([
      { type: 'Hero', props: { id: 'a', sample: true } },
      { type: 'Text', props: { id: 'b' } },
      { type: 'Columns', props: { id: 'c', left: [{ type: 'Hero', props: { id: 'd', sample: true } }] } },
    ])
    expect(sampleSections(d)).toBe(2)
    const checks = publishChecks([{ label: 'Home', doc: d, seo: { title: 'Home', description: 'Welcome' } }], config)
    expect(checks.filter((c) => /sample words/.test(c.text))).toEqual([{ ok: false, text: '2 sections still have sample words from a starter kit' }])
    expect(publishChecks([{ label: 'Home', doc: doc([]), seo: { title: 'Home', description: 'Welcome' } }], config).some((c) => /sample/.test(c.text))).toBe(false)
  })
})

describe('reading order and pinned overlap (LIVE-2600 phase 4)', () => {
  const config = { components: { Hero: { fields: { title: {}, lead: {}, primaryLabel: {} }, render: () => null } } } as unknown as Config
  const doc = (placements: Record<string, unknown>, pins?: Record<string, unknown>) => ({ root: { props: { websiteLayout: { h1: { desktop: { placements, ...(pins ? { pins } : {}) } } } } }, content: [{ type: 'Hero', props: { id: 'h1' } }] }) as unknown as Data
  it('passes when the button is still drawn after the words read before it', () => {
    expect(readingOrderSections(doc({ title: { column: 1, span: 12, row: 1 }, lead: { column: 1, span: 12, row: 2 }, primaryLabel: { column: 1, span: 4, row: 3 } }), config)).toBe(0)
  })
  it('warns when a button is dragged above the heading', () => {
    expect(readingOrderSections(doc({ primaryLabel: { column: 1, span: 4, row: 1 }, title: { column: 1, span: 12, row: 2 } }), config)).toBe(1)
    expect(publishChecks([{ label: 'Home', doc: doc({ primaryLabel: { column: 1, span: 4, row: 1 }, title: { column: 1, span: 12, row: 2 } }), seo: { title: 'x', description: 'y' } }], config).some((c) => !c.ok && /reading order/.test(c.text))).toBe(true)
  })
  it('a pinned button is out of the flow and is counted as an overlap instead', () => {
    const pinned = doc({ primaryLabel: { column: 1, span: 4, row: 1 }, title: { column: 1, span: 12, row: 2 } }, { primaryLabel: { anchor: 'top-right', x: 2, y: 2 } })
    expect(readingOrderSections(pinned, config)).toBe(0)
    expect(pinnedElements(pinned)).toBe(1)
  })
})
