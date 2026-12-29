import { describe, expect, it, vi } from 'vitest'
import { getListing, listListings, listSavedClassifieds } from '@/lib/marketplace'

const sample = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }))
vi.mock('@/lib/listing-seeder/seed-owner', () => ({ resolveSeedOwnerProfileId: async () => 'seller' }))
vi.mock('@/lib/discover', () => ({ listReadFailClosed: async () => [sample.row] }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        limit: async () => ({ data: [{ listing: sample.row }] }),
        maybeSingle: async () => ({ data: sample.row }),
      }
      return query
    },
  }),
}))

describe('Classifieds item details', () => {
  it('gives the editor an array when a stored listing has a JSON object for details', async () => {
    sample.row = { id: 'blanket', author_id: 'seller', details: {} }
    const listing = await getListing('blanket')
    expect(listing?.details).toEqual([])
    expect(listing?.author_id).toBe('seller')
    expect(sample.row.details).toEqual({})
  })

  it('preserves valid pairs in order and skips malformed entries on all three read paths', async () => {
    const size = { label: 'Size', value: 'Large' }
    const color = { label: 'Color', value: 'Blue' }
    sample.row = {
      id: 'blanket', author_id: 'seller', claim_token: 'sample', claimed_at: null,
      details: [null, size, { label: 1, value: 'Unknown' }, {}, { label: 'Other', value: [] }, 'invalid', color],
    }
    const results = [await getListing('blanket'), ...(await listListings()), ...(await listSavedClassifieds('viewer'))]
    expect(results).toHaveLength(3)
    for (const listing of results) {
      expect(listing?.details).toEqual([size, color])
      expect(listing?.seededUnclaimed).toBe(true)
    }
  })

  it('leaves a missing listing missing', async () => {
    sample.row = null
    expect(await getListing('absent')).toBeNull()
  })
})
