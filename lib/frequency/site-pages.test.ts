import { describe, expect, it } from 'vitest'
import { OPERATOR_CTA_HREF, OPERATOR_CTA_LABEL } from '@/lib/site'
import { OPEN_SPACE_DOOR } from './site-nav'
import { OPERATOR_DOOR, resolveSitePage } from './site-pages'

// SCAN-1622: the header's button on a business page opens a Space, never the member beta sign-up.
describe('header action by page', () => {
  it('spells the same operator door lib/site.ts does', () => {
    expect(OPERATOR_DOOR).toBe(OPERATOR_CTA_HREF)
    expect(OPEN_SPACE_DOOR).toBe(OPERATOR_CTA_HREF)
  })

  it.each(['/pricing', '/for', '/for/coaches-and-healers', '/themes', '/themes/nocturne', '/vs', '/vs/meetup'])(
    '%s offers Open your Space',
    (path) => {
      expect(resolveSitePage(path).cta).toEqual({ href: OPERATOR_CTA_HREF, label: OPERATOR_CTA_LABEL })
    },
  )

  it.each([
    '/create-a-space',
    '/launch-your-business',
    '/free-spotlight',
    '/launch-your-website',
    '/post-your-event',
    '/start-a-series',
    '/email-marketing',
    '/walkthrough',
  ])('%s carries no header button (the page is the action)', (path) => {
    expect(resolveSitePage(path).cta).toBe('none')
  })

  it('keeps the people pages on Get started', () => {
    for (const path of ['/', '/the-community', '/how-to-start-a-circle', '/about']) expect(resolveSitePage(path).cta ?? 'side').toBe('side')
  })

  // LIVE-4956: the two wings never mix (guidelines/website-strategy.md). Business pages wear the Spaces side.
  it.each(['/for', '/for/studios', '/vs', '/vs/meetup', '/create-a-space', '/launch-your-business', '/free-spotlight', '/walkthrough', '/courses', '/courses/business-of-community', '/launch-school'])(
    '%s sits on the Spaces wing',
    (path) => {
      const row = resolveSitePage(path)
      expect(row.side).toBe('e')
      expect(row.mood).toBe('spaces')
    },
  )

  it('keeps member and reading pages on the People wing', () => {
    for (const path of ['/the-community', '/how-to-start-a-circle', '/about', '/loneliness']) expect(resolveSitePage(path).side).toBe('p')
  })
})
