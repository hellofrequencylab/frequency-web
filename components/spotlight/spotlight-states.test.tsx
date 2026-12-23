import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'

// THE SPOTLIGHT EDITORS' DEAD ENDS HAVE A WAY ON. The member editor (/settings/profile/spotlight) and the Space
// editor (/spaces/<slug>/manage/spotlight) are both opened from the app library (/apps). A denied or missing
// page, and a page that failed to load, each say what happened in plain words and link back to the library;
// the failure also offers a retry. Loading is the parent segment's skeleton (settings/loading.tsx,
// spaces/[slug]/loading.tsx). Markup only: no browser or phone was used.
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'sample-studio' }) }))

import MemberNotFound from '@/app/(main)/settings/profile/spotlight/not-found'
import MemberError from '@/app/(main)/settings/profile/spotlight/error'
import SpaceNotFound from '@/app/(main)/spaces/[slug]/manage/spotlight/not-found'
import SpaceError from '@/app/(main)/spaces/[slug]/manage/spotlight/error'
import { SpotlightLibraryLink, spotlightLibraryHref } from './library-link'

const failure = Object.assign(new Error('boom'), { digest: 'd1' })
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))

describe('the way back to the library', () => {
  it('is My apps for a member and the Space shelf for a Space, with the slug escaped', () => {
    expect(spotlightLibraryHref()).toBe('/apps')
    expect(spotlightLibraryHref('sample-studio')).toBe('/apps?space=sample-studio')
    expect(spotlightLibraryHref('a b&c')).toBe('/apps?space=a%20b%26c')
    expect(renderToStaticMarkup(<SpotlightLibraryLink />)).toMatch(/href="\/apps"[^>]*>.*My apps/)
    expect(renderToStaticMarkup(<SpotlightLibraryLink slug="sample-studio" />)).toMatch(/href="\/apps\?space=sample-studio"[^>]*>.*Space apps/)
  })

  it('both editor pages carry it in their header', () => {
    for (const page of ['app/(main)/settings/profile/spotlight/page.tsx', 'app/(main)/spaces/[slug]/manage/spotlight/page.tsx']) {
      expect(readFileSync(page, 'utf8')).toMatch(/actions=\{<SpotlightLibraryLink/)
    }
  })
})

describe('denied or missing', () => {
  it('the member editor says so and links to My apps', () => {
    const html = renderToStaticMarkup(<MemberNotFound />)
    expect(html).toContain('Your Spotlight editor is not here')
    expect(hrefs(html)).toContain('/apps')
  })

  it('the Space editor says so without naming a Space, and links to My apps', () => {
    const html = renderToStaticMarkup(<SpaceNotFound />)
    expect(html).toContain('This Spotlight editor is not open to you')
    expect(html).not.toMatch(/sample/i)
    expect(hrefs(html)).toContain('/apps')
  })
})

describe('failed to load', () => {
  it('the member editor offers a retry and My apps', () => {
    const html = renderToStaticMarkup(<MemberError error={failure} reset={() => {}} />)
    expect(html).toContain('Your Spotlight editor did not load')
    expect(html).toContain('Try again')
    expect(hrefs(html)).toContain('/apps')
    expect(html).not.toContain('boom')
  })

  it('the Space editor offers a retry and that Space on the shelf', () => {
    const html = renderToStaticMarkup(<SpaceError error={failure} reset={() => {}} />)
    expect(html).toContain('The Spotlight editor did not load')
    expect(html).toContain('Try again')
    expect(hrefs(html)).toContain('/apps?space=sample-studio')
    expect(html).not.toContain('boom')
  })
})
