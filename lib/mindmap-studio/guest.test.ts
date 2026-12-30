import { it, expect } from 'vitest'
import { mapImage, outlineMap, outlineRows, workshop } from './guest'
import { readMap, editIdea, reorder } from './model'

it('reopens a six-line workshop across an editable export', () => {
  const doc = outlineMap(workshop)
  expect(outlineRows(doc).map((n) => n.depth)).toEqual([0, 1, 2, 2, 1, 2])
  const moved = editIdea(reorder(doc, 'n2', 1), 'n2', { parent: 'n4', label: 'Pick a room' })
  expect(readMap(JSON.parse(JSON.stringify(moved)))).toEqual(moved)
  expect(() => readMap(editIdea(doc, 'n1', { parent: 'n2' }))).toThrow()
})
it('escapes labels and excludes private notes and links from images', () => {
  const image = mapImage(
    editIdea(outlineMap(workshop), 'n2', {
      label: '<script> & tea',
      note: 'hidden',
      url: 'https://example.org',
    }),
  )
  expect(image).toContain('&lt;script&gt; &amp; tea')
  expect(image).not.toMatch(/<script>|hidden|example.org/)
  expect(() => outlineMap(' ')).toThrow()
})
