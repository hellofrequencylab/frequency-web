import { expect, it } from 'vitest'
import { ownImagePlacements } from './own-image-placements'

it('shows only page names and publication state in this Space and omits every unrelated placement', () => {
  const places = ['space_page:s:home:live', 'space_page:s:classes:draft', 'space_layout:s:layout:live',
    'space_page:s2:private:live', 'space_plan:s:id:live', 'pages:root:private:live', 'other:s:private:draft']
    .map((key) => ({ key, live: key.endsWith(':live'), label: 'sensitive', href: '/sensitive', hits: 2 }))
  expect(ownImagePlacements('s', { ok: true, pages: 7, refs: 14, places })).toEqual([
    { name: 'Home page', live: true }, { name: 'classes', live: false }, { name: 'Space profile', live: true },
  ])
})
