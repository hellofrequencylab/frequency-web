import { describe, expect, it } from 'vitest'
import { applyCatalogQuery, catalogCounts, catalogHref, readCatalogQuery } from './catalog-view'
import type { CommerceProduct } from './types'

// LIVE-3293: the Shop console's Catalog list narrows by status tab, type, search and sort, all from the URL.
type Row = Pick<CommerceProduct, 'status' | 'productKind' | 'title' | 'tags' | 'priceCents' | 'createdAt' | 'updatedAt'>
const row = (p: Partial<Row>): Row => ({
  status: 'active',
  productKind: 'physical',
  title: 'Item',
  tags: [],
  priceCents: 1000,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...p,
})

const items = [
  row({ title: 'Copper ring', priceCents: 2222, createdAt: '2026-12-07T00:00:00Z', tags: ['copper'] }),
  row({ title: 'Sound bath', productKind: 'service', priceCents: 8500, updatedAt: '2026-12-09T00:00:00Z' }),
  row({ title: 'Draft pendant', status: 'draft', priceCents: 3000 }),
  row({ title: 'Old mug', status: 'archived' }),
  row({ title: 'Full moon ticket', productKind: 'ticket', status: 'sold_out', priceCents: 1800 }),
]

describe('catalog view (LIVE-3293)', () => {
  it('reads defaults and refuses unknown values', () => {
    expect(readCatalogQuery({})).toEqual({ view: 'all', type: 'all', sort: 'newest', q: '' })
    expect(readCatalogQuery({ view: 'nope', sort: ['price_low'], q: '  ring ' })).toEqual({ view: 'all', type: 'all', sort: 'price_low', q: 'ring' })
  })

  it('counts each tab over the whole catalog, with archived out of All', () => {
    expect(catalogCounts(items)).toEqual({ all: 4, live: 3, hidden: 1, archived: 1 })
  })

  it('filters by tab, type and search (title or tag)', () => {
    const q = readCatalogQuery({})
    expect(applyCatalogQuery(items, q).map((r) => r.title)).not.toContain('Old mug')
    expect(applyCatalogQuery(items, { ...q, view: 'archived' }).map((r) => r.title)).toEqual(['Old mug'])
    expect(applyCatalogQuery(items, { ...q, type: 'services' }).map((r) => r.title)).toEqual(['Sound bath'])
    expect(applyCatalogQuery(items, { ...q, q: 'COPPER' }).map((r) => r.title)).toEqual(['Copper ring'])
  })

  it('sorts by price, name and last edit', () => {
    const q = readCatalogQuery({})
    expect(applyCatalogQuery(items, { ...q, sort: 'price_high' })[0].title).toBe('Sound bath')
    expect(applyCatalogQuery(items, { ...q, sort: 'name' })[0].title).toBe('Copper ring')
    expect(applyCatalogQuery(items, { ...q, sort: 'edited' })[0].title).toBe('Sound bath')
  })

  it('keeps the bare URL for the default view', () => {
    const q = readCatalogQuery({})
    expect(catalogHref('/s', q)).toBe('/s')
    expect(catalogHref('/s', q, { view: 'hidden', q: 'ring' })).toBe('/s?view=hidden&q=ring')
  })
})
