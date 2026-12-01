import { describe, expect, it } from 'vitest'
import { dealDrawerHref } from './deal-href'
import { plansPlaceHref, projectsChip } from '@/lib/calendar/plans-place'

describe('dealDrawerHref (SCAN-1412)', () => {
  it('opens the deal in the Projects page side drawer, under the Deals chip', () => {
    const href = dealDrawerHref('d1', 'meld')
    expect(href).toBe('/spaces/meld/settings/plans?kind=deals&deal=d1')
    // The Projects page reads the same address back.
    const q = new URLSearchParams(href.split('?')[1])
    // Deals are a kind of project now (owner 2026-12-01): the older chip word lands on the Deals kind.
    expect(projectsChip(q.get('kind'))).toBe('clients')
    expect(plansPlaceHref('meld', { kind: 'clients', deal: 'd1' })).toBe('/spaces/meld/settings/plans?kind=clients&deal=d1')
  })
})
