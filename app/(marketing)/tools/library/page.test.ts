import { expect, it, vi } from 'vitest'
import { INTENTIONALLY_EXCLUDED, sitemapLiteralRoutes } from '@/scripts/check-seo.mjs'
import LibraryPage, { metadata } from './page'

vi.mock('@/lib/auth', () => ({ getCachedViewerProfile: async () => null }))
vi.mock('@/components/frequency/site/pages/tools/studio-library', () => ({ StudioLibrary: () => null }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => { throw new Error(to) },
}))

it('keeps the signed-in library private and the public generator discoverable', () => {
  expect(metadata.robots).toEqual({ index: false, follow: false })
  expect(metadata.referrer).toBe('no-referrer')
  const advertised = sitemapLiteralRoutes()
  expect(advertised.has('/tools/library')).toBe(false)
  expect(advertised.has('/tools/qr')).toBe(true)
  expect(INTENTIONALLY_EXCLUDED.has('/tools/library')).toBe(true)
})

it.each<[string | undefined, string]>([
  ['qr', '/tools/library?resume=qr'],
  ['https://example.org/', '/tools/library'],
  [undefined, '/tools/library'],
])('requires sign-in and preserves only a QR resume marker (%s)', async (resume, destination) => {
  await expect(LibraryPage({ searchParams: Promise.resolve({ resume }) }))
    .rejects.toThrow(new Error('/sign-in?next=' + encodeURIComponent(destination)))
})
