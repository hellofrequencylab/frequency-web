import { describe, expect, it } from 'vitest'
import { addMenuItems, designerStatusLine, stepIndex } from './designer-core'

const blocks = [
  { id: 'eventCard', label: 'Event', description: 'Pulls live from your calendar' },
  { id: 'heading', label: 'Heading', description: 'A big line of text' },
  { id: 'button', label: 'Button' },
]

describe('addMenuItems', () => {
  it('lists every block, then placeable saved sections, with no query', () => {
    const items = addMenuItems(blocks, [
      { id: 's1', name: 'Sign-off', type: 'text', placeable: true },
      { id: 's2', name: 'Promo', type: 'heading', placeable: false },
    ], '')
    expect(items.map((i) => i.id)).toEqual(['eventCard', 'heading', 'button', 's1'])
    expect(items[3]).toMatchObject({ kind: 'saved', note: 'Saved for other emails' })
  })

  it('filters by the start of a word in the label or note', () => {
    expect(addMenuItems(blocks, [], 'ev').map((i) => i.id)).toEqual(['eventCard'])
    expect(addMenuItems(blocks, [], 'calendar').map((i) => i.id)).toEqual(['eventCard'])
    expect(addMenuItems(blocks, [], 'BUT').map((i) => i.id)).toEqual(['button'])
    expect(addMenuItems(blocks, [], 'zzz')).toEqual([])
  })
})

describe('designerStatusLine', () => {
  it('reads like the screens', () => {
    expect(designerStatusLine('draft', false)).toBe('Draft. Saved just now')
    expect(designerStatusLine('draft', true)).toBe('Draft. Saving')
    expect(designerStatusLine('scheduled', false)).toBe('Scheduled. Saved just now')
  })
})

describe('stepIndex', () => {
  it('wraps both ways', () => {
    expect(stepIndex(0, -1, 3)).toBe(2)
    expect(stepIndex(2, 1, 3)).toBe(0)
    expect(stepIndex(0, 1, 0)).toBe(0)
  })
})
