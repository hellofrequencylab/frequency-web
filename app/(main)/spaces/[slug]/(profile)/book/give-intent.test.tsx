import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { headerCtaFunctionHref } from '@/lib/spaces/header-cta'
import Page from './page'

vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => null }))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => ({ slug, id: 'room', preferences: {} }),
}))
vi.mock('@/lib/spaces/active-space', () => ({ setActiveSpace: vi.fn() }))
vi.mock('@/lib/spaces/profile-metadata', () => ({ spaceProfileMetadata: vi.fn() }))
vi.mock('@/lib/sites/shear-collective', () => ({ collectiveSpaceLink: () => '/team-bookings' }))
vi.mock('@/lib/sites/editor/state', () => ({ publishedWebsiteSnapshot: () => ({}) }))
vi.mock('@/lib/spaces/website', () => ({ readWebsitePublished: () => true }))
vi.mock('@/lib/marketing/made-with', () => ({ madeWithUrl: () => '/' }))
vi.mock('@/components/spaces/profile-body-skeleton', () => ({ ProfileBodySkeleton: () => null }))
// A Space with a fund and active appointments. The real widget prioritizes bookings unless asked for the fund.
vi.mock('@/components/widgets/entity/entity-cta', () => ({
  EntityCta: ({ give }: { give?: boolean }) => <div>{give ? 'Fund' : 'Scheduler'}</div>,
}))
async function view(query: Record<string, string | string[] | undefined>, slug = 'sample') {
  return renderToStaticMarkup(
    await Page({ params: Promise.resolve({ slug }), searchParams: Promise.resolve(query) }),
  )
}
it('honors the published Donate link and the fund preview', async () => {
  const path = headerCtaFunctionHref('donate', '/spaces/sample')
  expect(await view(Object.fromEntries(new URL(path, 'https://example.org').searchParams))).toContain('Fund')
  expect(await view({ give: '1' })).toContain('Fund')
})
it('keeps ordinary and ambiguous booking links on the scheduler', async () => {
  for (const query of [{}, { give: '0' }, { give: ['1', '0'] }, { give: '1', service: 'valid-id' }])
    expect(await view(query)).toContain('Scheduler')
})
it('keeps explicit donations out of the collective calendar', async () => {
  expect(await view({ give: '1' }, 'shearkarma')).toContain('Fund')
})
