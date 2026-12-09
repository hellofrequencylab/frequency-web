import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/spaces/store', () => ({
  getSpaceBySlug: vi.fn(async (slug: string) => ({
    id: `id-${slug}`,
    slug,
    name: slug === 'hq' ? 'Frequency' : 'Yoga Loft',
    brandName: null,
    status: 'active',
    type: 'business',
    city: null,
    networkConnected: true,
  })),
  getSpaceVisibility: vi.fn(async () => 'public'),
}))
vi.mock('@/lib/spaces/tagline', () => ({ readTagline: vi.fn(async () => 'Gather like it matters.') }))
vi.mock('@/lib/sites/profile-canonical', () => ({
  profileCanonicalSite: vi.fn(() => null),
  resolveProfileSiteCanonical: vi.fn(async () => null),
}))

import { spaceProfileMetadata } from './profile-metadata'
import { SITE_DESCRIPTION } from '@/lib/site'

describe('the platform\'s own Space description', () => {
  it('says what the site is, not "a business on Frequency"', async () => {
    const meta = await spaceProfileMetadata('hq')
    expect(meta.description).not.toMatch(/a business on Frequency/)
    expect(meta.description).toBe(SITE_DESCRIPTION.length > 155 ? `${SITE_DESCRIPTION.slice(0, 152).trimEnd()}...` : SITE_DESCRIPTION)
  })

  it('leaves every other Space on its own line', async () => {
    const meta = await spaceProfileMetadata('yoga-loft')
    expect(meta.description).toMatch(/^Yoga Loft: a .* on Frequency\. Gather like it matters\.$/)
  })
})
