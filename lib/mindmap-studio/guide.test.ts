import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ICONS, KINDS, MAX_PARTS, answersOf, blankPart, buildMap, shades, starter, styledMap, type Kind } from './guide'
import { editIdea, idea, parseNotes, prune, readMap } from './model'

const kinds = Object.keys(KINDS) as Kind[]
const studio = () => ({ ...starter('business'), name: 'Juniper Street Studio', about: 'Yoga for neighbors.' })

describe('Guided maps', () => {
  it('turns every kind into a map that saves and reopens with the same answers', () => {
    for (const kind of kinds) {
      const answers = { ...starter(kind), name: 'Sample' }
      answers.parts[0].leftSteps = ['Book a class', 'Come early']
      const doc = readMap(JSON.parse(JSON.stringify(buildMap(answers))))
      expect(answersOf(doc)).toEqual(answers)
      expect(styledMap(doc)!.graph.rootIds).toHaveLength(4)
    }
  })
  it('names an empty side after the people on it, and drops blank steps and unnamed parts', () => {
    const doc = buildMap({ ...studio(), parts: [{ ...blankPart('Pop-ups'), leftSteps: ['', '  ', 'Find us'] }, blankPart()] })
    expect(doc.ideas.map(n => n.label)).toEqual(['Juniper Street Studio', 'Pop-ups', 'Customers', 'Find us', 'Our team'])
  })
  it('stops offering the questions once the map holds something they would drop', () => {
    const doc = buildMap(studio())
    expect(answersOf({ ...doc, ideas: [...doc.ideas, idea('mine', 'p1', 'A branch of my own')] })).toBeNull()
    expect(answersOf(editIdea(doc, 'p1L', { url: 'https://example.com/' }))).toBeNull()
    expect(answersOf({ ...doc, links: [{ from: 'p1', to: 'p2', label: '' }] })).toBeNull()
    expect(answersOf(editIdea(doc, 'p1', { label: 'Word of mouth' }))!.parts[0].name).toBe('Word of mouth')
  })
  it('keeps every idea, link and web address in the drawing, including ones added by hand', () => {
    let doc = buildMap(studio())
    doc = readMap({ ...editIdea(doc, 'p2R', { url: 'https://example.com/a' }), ideas: [...editIdea(doc, 'p2R', { url: 'https://example.com/a' }).ideas, idea('mine', 'p1', 'By hand')], links: [{ from: 'mine', to: 'p2', label: '' }] })
    const { nodes } = styledMap(doc)!.graph
    const names = Object.values(nodes).map(n => n.name)
    for (const n of doc.ideas) expect(names).toContain(n.label)
    expect(nodes.a1R.children).toEqual(['n-mine'])
    expect(nodes['n-mine'].links).toEqual(['a2'])
    expect(nodes.a2R.url).toBe('https://example.com/a')
    expect(nodes.whole.children).toEqual(['a1', 'a2', 'a3', 'a4'])
  })
  it('leaves maps the four styles cannot show whole to the plain editor', () => {
    expect(styledMap(parseNotes('Notes', '# One\n# Two'))).toBeNull()
    const doc = buildMap(studio())
    const extra = Array.from({ length: MAX_PARTS }, (_, i) => idea('x' + i, 'root', 'Extra ' + i))
    expect(styledMap({ ...doc, ideas: [...doc.ideas, ...extra] })).toBeNull()
    expect(styledMap(['p1', 'p2', 'p3', 'p4'].reduce(prune, doc))).toBeNull()
  })
  it('uses only icons the renderer has', () => {
    const drawn = JSON.parse(readFileSync('components/frequency/site/pages/system-map/icons.json', 'utf8'))
    const used = [...ICONS.map(([name]) => name), ...kinds.flatMap(k => [...KINDS[k].icons, ...KINDS[k].parts.map(p => p.icon)])]
    for (const name of used) expect(drawn[name], name).toBeTruthy()
    const offered = new Set(ICONS.map(([name]) => name))
    for (const k of kinds) for (const p of KINDS[k].parts) expect(offered.has(p.icon), p.icon).toBe(true)
  })
  it('draws a Space in five readable shades of its own color', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    for (const hex of ['#c2552d', '#000000', '#ffffff', '#ffe600', '#1b2cc1']) {
      const { dark, light: day } = shades(hex)
      for (const c of [...dark, ...day]) expect(c).toMatch(/^#[0-9a-f]{6}$/)
      // Lines and icons need 3 to 1 against Stage (#0A0612) and Commons (#FAF4EA).
      for (const c of dark) expect((light(c) + 0.05) / (light('#0a0612') + 0.05), c).toBeGreaterThan(3)
      for (const c of day) expect((light('#faf4ea') + 0.05) / (light(c) + 0.05), c).toBeGreaterThan(3)
    }
  })
})
