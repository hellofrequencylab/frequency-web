import { describe, expect, it } from 'vitest'
import { dealDrawerHref } from './deal-href'
import { plansPlaceHref, projectsChip } from '@/lib/calendar/plans-place'

describe('dealDrawerHref (SCAN-1412)', () => {
  it('opens the deal in the Projects page side drawer, under the Deals chip', () => {
    const href = dealDrawerHref('d1', 'meld')
    expect(href).toBe('/spaces/meld/settings/plans?kind=deals&deal=d1')
    // The Projects page reads the same address back.
    const q = new URLSearchParams(href.split('?')[1])
    expect(projectsChip(q.get('kind'))).toBe('deals')
    expect(plansPlaceHref('meld', { kind: 'deals', deal: 'd1' })).toBe(href)
  })
})
