// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { FqHousingBody } from './marketplace-body'

vi.mock('@/app/themes/active/members-b', () => ({}))
vi.mock('@/app/themes/active/members-market', () => ({}))
vi.mock('./areas', () => ({ FqHiddenAreaNote: () => null }))
vi.mock('./area-nav', () => ({ FqAreaTip: () => null }))
vi.mock('./market-card', () => ({}))
vi.mock('./item-grid', () => ({}))
vi.mock('@/components/marketplace/save-listing-button', () => ({}))
vi.mock('@/components/marketplace/market-facet-form', () => ({}))
vi.mock('@/components/frequency/members/shared/hub-links', () => ({}))
vi.mock('@/components/frequency/members/shell/nav', () => ({}))

const filters = {
  type: 'studio',
  kind: 'rental',
  min: '800',
  max: '1700',
  beds: '1',
  by: '2027-01-30',
  pets: true,
  furnished: true,
  amenities: ['in_unit_laundry', 'parking'],
}
it('keeps the housing search when switching between rooms, homes and all types', () => {
  const root = document.createElement('div')
  root.innerHTML = renderToStaticMarkup(
    <FqHousingBody
      homes={[]}
      savedIds={[]}
      selectedType="studio"
      savedOnly={false}
      filters={filters}
      moreHref={null}
      hasFacets
    />,
  )
  const links = Array.from(root.querySelectorAll('a'))
  const find = (name: string) => links.find((a) => a.textContent?.trim() === name)!
  for (const name of ['Room', 'House', 'All']) {
    const link = find(name)
    const url = new URL(link.href)
    expect(url.pathname).toBe('/housing')
    expect(url.searchParams.get('type')).toBe(name === 'All' ? null : name.toLowerCase())
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      kind: 'rental',
      min: '800',
      max: '1700',
      beds: '1',
      pets: '1',
      furnished: '1',
      by: '2027-01-30',
    })
    expect(url.searchParams.getAll('amenity')).toEqual(filters.amenities)
  }
  expect(find('Find a roommate').getAttribute('href')).toBe('/housing/roommates')
  expect(find('Clear filters').getAttribute('href')).toBe('/housing')
})
