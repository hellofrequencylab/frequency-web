import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { sourceWithoutComments } from '@/test/source-shape'
import { CohostDoorLink, showCohostDoorLink } from './cohost-door-link'

// AN ACCEPTED COHOST'S WAY TO THE SCANNER. The scanner opens for a cohost, and the only link to it was
// on the Manage page, which a cohost cannot open. The event page now carries the link for them.
const PAGE = 'app/(main)/events/[slug]/event-member-page.tsx'

describe('the cohost link to Scan tickets', () => {
  it('shows for an accepted cohost who has no Manage page, on an event that is still on', () => {
    expect(showCohostDoorLink({ isCohost: true, canManage: false, isCancelled: false })).toBe(true)
  })

  it('stays away from everyone else', () => {
    // Someone who can manage already has Scan tickets on the Manage page.
    expect(showCohostDoorLink({ isCohost: true, canManage: true, isCancelled: false })).toBe(false)
    expect(showCohostDoorLink({ isCohost: false, canManage: false, isCancelled: false })).toBe(false)
    expect(showCohostDoorLink({ isCohost: true, canManage: false, isCancelled: true })).toBe(false)
    expect(showCohostDoorLink({ isCohost: true, canManage: false, isCancelled: null })).toBe(true)
  })

  it('is a plain link to the scanner, so the page loads with the camera allowed', () => {
    const html = renderToStaticMarkup(<CohostDoorLink slug="open studio" className="btn sm" />)
    expect(html).toContain('<a href="/scan/door/open%20studio" class="btn sm">')
    expect(html).toContain('Scan tickets')
  })

  it('is mounted on the event page in both action rows, behind the rule', () => {
    const code = sourceWithoutComments(PAGE, { imports: true })
    expect(code.match(/<CohostDoorLink/g)?.length).toBe(2)
    expect(code).toContain('showCohostDoorLink({ isCohost, canManage, isCancelled: event.is_cancelled })')
  })
})
