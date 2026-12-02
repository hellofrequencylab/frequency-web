import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('@/lib/site', () => ({ SITE_URL: 'https://example.com' }))

import { clientPlanDealLink, clientPlanHref, clientPlanTitle, getClientPlanForDeal, openClientPlanForDeal } from './client-plan'
import { parsePlanLinks, planTargetDef } from '@/lib/calendar/plans'

const DEAL = '11111111-1111-4111-8111-111111111111'

describe('clientPlanTitle', () => {
  it('names the person first, then what was sold', () => {
    expect(clientPlanTitle({ contactName: 'Awesome Possum', title: 'Business Founding Year' })).toBe(
      'Awesome Possum: Business Founding Year',
    )
  })

  it('uses whichever half exists, and never repeats a deal titled after its person', () => {
    expect(clientPlanTitle({ contactName: null, title: '  Business  upsell ' })).toBe('Business upsell')
    expect(clientPlanTitle({ contactName: 'Temple of Aset', title: null })).toBe('Temple of Aset')
    expect(clientPlanTitle({ contactName: 'Temple of Aset', title: 'temple of aset' })).toBe('Temple of Aset')
    expect(clientPlanTitle({ contactName: '', title: '' })).toBe('Client Plan')
  })

  it('fits the title column (200 characters)', () => {
    expect(clientPlanTitle({ contactName: 'A'.repeat(150), title: 'B'.repeat(150) }).length).toBe(200)
  })
})

describe('where a Client Plan points', () => {
  it('opens in the Plan drawer on the Space calendar, by slug', () => {
    expect(clientPlanHref('frequency', 'p1')).toBe('/spaces/frequency/settings/calendar?plan=p1')
  })

  it('links back to its deal with a url the Plan link parser keeps', () => {
    const link = clientPlanDealLink(DEAL, { id: 'root', slug: 'frequency' }, 'root')
    expect(link.url).toBe(`https://example.com/admin/crm/pipeline/${DEAL}`)
    expect(parsePlanLinks([link])).toEqual([link])
  })

  it("links a non-root Space's deal to that Space's own CRM page, never the staff-only Console", () => {
    const link = clientPlanDealLink(DEAL, { id: 's1', slug: 'house-of-fates' }, 'root')
    expect(link.url).toBe(`https://example.com/spaces/house-of-fates/crm/deals/${DEAL}`)
  })

  it('is a Plan kind with no Studio to open', () => {
    expect(planTargetDef('client').kind).toBe('client')
    expect(planTargetDef('client').createHref).toBeNull()
  })
})

describe('the IO half refuses a bad id before it touches the database', () => {
  it('reads no Plan for something that is not a deal id', async () => {
    expect(await getClientPlanForDeal('not-a-uuid')).toBeNull()
  })

  it('starts no Plan for something that is not a deal id', async () => {
    expect(await openClientPlanForDeal({ dealId: 'nope', actorProfileId: DEAL })).toEqual({ error: 'That deal no longer exists.' })
  })

  it('fails safe to "none" when the read throws (the columns not applied yet)', async () => {
    // The mocked admin client has no `from`, so the read throws; the card must still render.
    expect(await getClientPlanForDeal(DEAL)).toBeNull()
  })
})
