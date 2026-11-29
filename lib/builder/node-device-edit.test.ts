import { describe, it, expect } from 'vitest'
import { upgradeLayout, allNodes, type NodeLayout } from '@/lib/entity-blocks/node-tree'
import { sanitizeNodeLayout, setNodeContent } from '@/lib/entity-blocks/node-ops'
import { nodeDeviceVariants } from './node-responsive'
import { editDeviceFor, nodeContentFor, nodeFieldSources, resetNodeDeviceField, setNodeDeviceContent, setNodeDeviceField } from './node-device-edit'

// PROG-E5D: the Space page builder edits a block for one device. Desktop writes `content`, as before. Tablet
// and phone write only what differs into that device's `responsive` bag.

const HERO = 'nhero000001'
const EVENTS = 'nevents0001'
const page = (): NodeLayout =>
  upgradeLayout({
    rows: [
      { id: 'r1', columns: 1, cells: [[{ nid: HERO, type: 'photoHero', content: { title: 'Hello', subtitle: 'Come in', buttonOn: true } }]] },
      { id: 'r2', columns: 1, cells: [[{ nid: EVENTS, type: 'events', content: { title: 'What is on' } }]] },
    ],
    bench: [],
  })!
const hero = (l: NodeLayout) => allNodes(l).find((n) => n.nid === HERO)!
const events = (l: NodeLayout) => allNodes(l).find((n) => n.nid === EVENTS)!

describe('desktop editing is what it was', () => {
  it('a desktop field write is the same document setNodeContent wrote before', () => {
    const before = setNodeContent(page(), HERO, { title: 'Hi', subtitle: 'Come in', buttonOn: true })
    const now = setNodeDeviceField(page(), HERO, 'desktop', 'title', 'Hi')
    expect(now).toEqual(before)
    expect(JSON.stringify(now)).toBe(JSON.stringify(before))
    expect('responsive' in hero(now)).toBe(false)
  })

  it('a desktop clear deletes the key, and an emptied bag drops `content`', () => {
    const cleared = setNodeDeviceField(page(), HERO, 'desktop', 'subtitle', '')
    expect(hero(cleared).content).toEqual({ title: 'Hello', buttonOn: true })
    expect('content' in events(setNodeDeviceField(page(), EVENTS, 'desktop', 'title', undefined))).toBe(false)
  })

  it('a desktop whole-bag write is setNodeContent', () => {
    const props = { title: 'New' }
    expect(setNodeDeviceContent(page(), HERO, 'desktop', props)).toEqual(setNodeContent(page(), HERO, props))
  })

  it('desktop content is read as the node`s own bag, the same reference', () => {
    const l = page()
    expect(nodeContentFor(hero(l), 'desktop')).toBe(hero(l).content)
    expect(nodeContentFor(hero(l), 'phone')).toBe(hero(l).content)
  })
})

describe('tablet and phone write a sparse setting for that device only', () => {
  it('a phone field write lands in responsive.phone and leaves content and tablet alone', () => {
    const next = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
    expect(hero(next).content).toEqual({ title: 'Hello', subtitle: 'Come in', buttonOn: true })
    expect(hero(next).responsive).toEqual({ phone: { title: 'Hi' } })
    expect(nodeContentFor(hero(next), 'phone')).toEqual({ title: 'Hi', subtitle: 'Come in', buttonOn: true })
    expect(nodeContentFor(hero(next), 'tablet')).toBe(hero(next).content)
    expect(nodeContentFor(hero(next), 'desktop')).toBe(hero(next).content)
  })

  it('two phone writes both land, and a tablet write keeps the phone one', () => {
    let l = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
    l = setNodeDeviceField(l, HERO, 'phone', 'buttonOn', false)
    l = setNodeDeviceField(l, HERO, 'tablet', 'title', 'Mid')
    expect(hero(l).responsive).toEqual({ phone: { title: 'Hi', buttonOn: false }, tablet: { title: 'Mid' } })
  })

  it('a value equal to desktop is not stored, and setting it back removes the setting with no residue', () => {
    const l = page()
    expect(setNodeDeviceField(l, HERO, 'phone', 'title', 'Hello')).toBe(l)
    const set = setNodeDeviceField(l, HERO, 'phone', 'title', 'Hi')
    const back = setNodeDeviceField(set, HERO, 'phone', 'title', 'Hello')
    expect('responsive' in hero(back)).toBe(false)
    expect(back).toEqual(l)
  })

  it('words cleared on a phone are stored blank; a toggle switched off is stored', () => {
    const l = setNodeDeviceField(setNodeDeviceField(page(), HERO, 'phone', 'subtitle', ''), HERO, 'phone', 'buttonOn', false)
    expect(hero(l).responsive).toEqual({ phone: { subtitle: '', buttonOn: false } })
    expect(nodeContentFor(hero(l), 'phone')).toEqual({ title: 'Hello', subtitle: '', buttonOn: false })
  })

  it('a whole-bag write from the rail stores only what differs', () => {
    const shown = { ...nodeContentFor(hero(page()), 'phone'), title: 'Hi' }
    const l = setNodeDeviceContent(page(), HERO, 'phone', shown)
    expect(hero(l).responsive).toEqual({ phone: { title: 'Hi' } })
    expect(hero(l).content).toEqual(hero(page()).content)
  })

  it('reset takes one setting back to desktop and keeps the rest', () => {
    let l = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
    l = setNodeDeviceField(l, HERO, 'phone', 'buttonOn', false)
    const one = resetNodeDeviceField(l, HERO, 'phone', 'title')
    expect(hero(one).responsive).toEqual({ phone: { buttonOn: false } })
    const none = resetNodeDeviceField(one, HERO, 'phone', 'buttonOn')
    expect('responsive' in hero(none)).toBe(false)
    expect(none).toEqual(page())
    expect(resetNodeDeviceField(none, HERO, 'phone', 'title')).toBe(none)
  })

  it('says where each setting comes from', () => {
    const l = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
    expect(nodeFieldSources(hero(l), 'phone', ['title', 'subtitle', 'image'])).toEqual([
      { key: 'title', source: 'phone' },
      { key: 'subtitle', source: 'desktop' },
      { key: 'image', source: null },
    ])
    expect(nodeFieldSources(hero(l), 'tablet', ['title'])).toEqual([{ key: 'title', source: 'desktop' }])
  })

  it('a block that draws live data stays the same on every device: a phone edit writes its content', () => {
    expect(editDeviceFor('events', 'phone')).toBe('desktop')
    expect(editDeviceFor('photoHero', 'phone')).toBe('phone')
    const l = setNodeDeviceField(page(), EVENTS, 'phone', 'title', 'Soon')
    expect(events(l).content).toEqual({ title: 'Soon' })
    expect('responsive' in events(l)).toBe(false)
  })
})

describe('through the Space write guard, and on to the public page', () => {
  it('the saved document keeps the phone setting, and the public copies draw it', () => {
    let l = setNodeDeviceField(page(), HERO, 'phone', 'title', 'Hi')
    l = setNodeDeviceField(l, HERO, 'phone', 'subtitle', '')
    const saved = sanitizeNodeLayout(l, 'space')!
    expect(hero(saved).responsive).toEqual({ phone: { title: 'Hi', subtitle: '' } })
    // Desktop content is stored sparse: the write guard drops a toggle at its default, as it always has.
    expect(hero(saved).content).toEqual({ title: 'Hello', subtitle: 'Come in' })
    const variants = nodeDeviceVariants(hero(saved))
    expect(variants.map((v) => v.devices)).toEqual([['desktop', 'tablet'], ['phone']])
    expect(variants[1]!.node.content).toEqual({ title: 'Hi', subtitle: '' })
  })

  it('a document edited on desktop only saves with no `responsive` anywhere', () => {
    let l = setNodeDeviceField(page(), HERO, 'desktop', 'title', 'Hi')
    l = setNodeDeviceContent(l, EVENTS, 'desktop', { title: 'Soon' })
    expect(JSON.stringify(sanitizeNodeLayout(l, 'space'))).not.toContain('responsive')
  })
})
