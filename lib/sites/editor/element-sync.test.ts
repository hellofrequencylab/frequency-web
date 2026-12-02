// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { elementAt, elementFocus, elementLabel, findElement, sectionElements, sectionIdFor } from './element-sync'

// LIVE-2678: one element name joins the Layers row, the canvas element and the inspector field.
const section = () => {
  const node = document.createElement('section')
  node.innerHTML = `<div class="site-doc-section" data-el-root><p data-el="eyebrow">Hi</p><h2 data-el="title"><span>Big</span> words</h2>
    <div data-el-group><div data-el="rows"><article data-el="rows.0"><b>One</b></article><article data-el="rows.1">Two</article></div></div>
    <a data-el="primaryLabel" href="/go">Go<div class="we-layout-handles"><button class="we-move-handle">m</button></div></a><img data-el="image" alt=""><p data-el="title">Again</p></div>
    <div class="we-micro"><button>Up</button></div><button class="we-spacing-handle"></button>`
  document.body.append(node)
  return node
}

describe('element sync', () => {
  it('lists every named element once, in reading order, with its depth, label and kind', () => {
    const list = sectionElements(section(), { title: { label: 'Heading' }, rows: { label: 'Rows' } })
    expect(list.map((el) => el.name)).toEqual(['eyebrow', 'title', 'rows', 'rows.0', 'rows.1', 'primaryLabel', 'image'])
    expect(list.find((el) => el.name === 'rows.1')).toMatchObject({ label: 'Rows 2', depth: 1, kind: 'text' })
    expect(list.find((el) => el.name === 'title')?.label).toBe('Heading')
    expect(list.find((el) => el.name === 'primaryLabel')).toMatchObject({ label: 'Primary Label', kind: 'action' })
    expect(list.find((el) => el.name === 'image')?.kind).toBe('picture')
  })
  it('finds the innermost element a click landed in, and nothing for the section controls', () => {
    const node = section()
    expect(elementAt(node.querySelector('h2 span'), node)).toBe('title')
    expect(elementAt(node.querySelector('[data-el="rows.0"] b'), node)).toBe('rows.0')
    expect(elementAt(node.querySelector('.we-move-handle'), node)).toBe('primaryLabel')
    expect(elementAt(node.querySelector('.we-micro button'), node)).toBeNull()
    expect(elementAt(node.querySelector('.we-spacing-handle'), node)).toBeNull()
    expect(elementAt(node.querySelector('.site-doc-section'), node)).toBeNull()
  })
  it('finds the first element drawn under a name', () => {
    const node = section()
    expect(findElement(node, 'title')?.textContent).toContain('Big')
    expect(findElement(node, 'missing')).toBeNull()
  })
  it('points an element at its inspector field, a list row at its card', () => {
    expect(elementFocus('title')).toEqual({ field: 'title', path: [] })
    expect(elementFocus('rows.2')).toEqual({ field: 'rows', path: [2] })
    expect(elementLabel('ctaLabel')).toBe('Cta Label')
  })
  it('finds the page section that holds a block inside a column', () => {
    const content = [{ type: 'Hero', props: { id: 'hero' } }, { type: 'Columns', props: { id: 'cols', left: [{ type: 'Text', props: { id: 't1' } }], right: [{ type: 'Box', props: { id: 'box', inner: [{ type: 'Text', props: { id: 'deep' } }] } }] } }]
    expect(sectionIdFor(content, 'hero')).toBe('hero')
    expect(sectionIdFor(content, 't1')).toBe('cols')
    expect(sectionIdFor(content, 'deep')).toBe('cols')
    expect(sectionIdFor(content, 'nope')).toBeNull()
  })
})
