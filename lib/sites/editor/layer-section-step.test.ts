import { describe, expect, it } from 'vitest'
import { layerSectionTarget, type LayerNode } from './layer-focus'

// LIVE-4930 (PROG-E6): Alt and Up or Down past the end of a column carries a block into the next section with columns.
const leaf = (id: string): LayerNode => ({ id, slots: [] })
const tree: LayerNode[] = [
  { id: 'intro', slots: [{ key: 'main', children: [leaf('x')] }] },
  leaf('band'),
  { id: 'row', slots: [{ key: 'left', children: [leaf('a'), leaf('b')] }, { key: 'right', children: [leaf('c')] }] },
  { id: 'outro', slots: [{ key: 'only', children: [leaf('y'), leaf('z')] }] },
]

describe('layerSectionTarget', () => {
  it('moves the first block of a column up into the end of the section above, passing a section with no columns', () => {
    expect(layerSectionTarget(tree, 'a', -1)).toEqual({ parentId: 'intro', slotKey: 'main', index: 1 })
  })
  it('moves the last block of a column down into the start of the section below, with the column clamped', () => {
    expect(layerSectionTarget(tree, 'c', 1)).toEqual({ parentId: 'outro', slotKey: 'only', index: 0 })
    expect(layerSectionTarget(tree, 'b', 1)).toEqual({ parentId: 'outro', slotKey: 'only', index: 0 })
  })
  it('leaves a block with room in its column, a top-level section, and the page edges to the old move', () => {
    expect(layerSectionTarget(tree, 'a', 1)).toBeNull()
    expect(layerSectionTarget(tree, 'b', -1)).toBeNull()
    expect(layerSectionTarget(tree, 'row', 1)).toBeNull()
    expect(layerSectionTarget(tree, 'x', -1)).toBeNull()
    expect(layerSectionTarget(tree, 'z', 1)).toBeNull()
  })
  it('only a block sitting directly in a top-level section crosses', () => {
    const nested: LayerNode[] = [{ id: 'outer', slots: [{ key: 'main', children: [{ id: 'inner', slots: [{ key: 'one', children: [leaf('deep')] }] }] }] }, { id: 'next', slots: [{ key: 'main', children: [] }] }]
    expect(layerSectionTarget(nested, 'deep', 1)).toBeNull()
  })
})
