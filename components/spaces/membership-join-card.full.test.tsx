// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ join: vi.fn(), checkout: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/spaces/memberships-actions', () => ({ joinTier: h.join, startSpaceMembershipCheckout: h.checkout, settleSpaceMembershipAction: vi.fn() }))
vi.mock('@/lib/billing/stripe-browser', () => ({ warmStripeBrowser: vi.fn() }))
vi.mock('@/components/billing/checkout-panel', () => ({ default: () => null }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
import { MembershipJoinCard } from './membership-join-card'

const tier = { id: 'gold', name: 'Gold', priceCents: 2500, annualPriceCents: null, interval: 'month' as const, description: null, benefits: [], capacity: 1, waitlist: true, sort: 0, isActive: true }
async function show(waitlist: boolean, spotsLeft: number | null) {
  const host = document.body.appendChild(document.createElement('div'))
  await act(async () => createRoot(host).render(<MembershipJoinCard spaceId="s" tier={{ ...tier, waitlist }} billingOn spotsLeft={spotsLeft} />))
  return { host, press: () => act(async () => host.querySelector('button')!.click()) }
}
beforeEach(() => {
  h.join.mockReset().mockResolvedValue({ data: { waitlisted: true } })
  h.checkout.mockReset().mockResolvedValue({ error: 'tier_full' })
})

it('a full paid tier joins the waitlist and never opens checkout', async () => {
  const { host, press } = await show(true, 0)
  expect(host.textContent).toContain('Joining the waitlist is free')
  await press()
  expect(h.checkout).not.toHaveBeenCalled()
  expect(h.join).toHaveBeenCalledWith('s', 'gold', 'month')
})

it('when the server says it just filled, says nobody was charged and offers the waitlist without joining it for them', async () => {
  const { host, press } = await show(true, null)
  await press()
  expect(host.textContent).toContain('you have not been charged')
  expect(host.querySelector('button')!.textContent).toContain('Join the waitlist')
  expect(h.join).not.toHaveBeenCalled()
})

it('with no waitlist the card closes', async () => {
  const { host, press } = await show(false, 1)
  await press()
  expect(host.querySelector('button')!.disabled).toBe(true)
  expect(h.join).not.toHaveBeenCalled()
})
