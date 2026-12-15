import { describe, it, expect, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }))
vi.mock('@/lib/spaces/booking-actions', () => ({
  listOpenSlotsForService: vi.fn(() => new Promise(() => {})),
  listGuestOpenSlotsAction: vi.fn(() => new Promise(() => {})),
  setSpaceServiceTypes: vi.fn(),
  setBookingPolicy: vi.fn(),
  createBooking: vi.fn(),
  createGuestBookingAction: vi.fn(),
  rescheduleBooking: vi.fn(),
  startServiceDeposit: vi.fn(),
}))
vi.mock('@/components/billing/checkout-panel', () => ({ default: () => null }))
vi.mock('@/lib/billing/stripe-browser', () => ({ warmStripeBrowser: () => {} }))
vi.mock('@/app/(main)/marketplace/commerce-actions', () => ({ settleCommerceOrderAction: vi.fn() }))

import { BookingServiceMember } from './booking-service-member'
import { BookingServiceTypesForm } from './booking-service-types-form'
import { BookingPolicyForm } from './booking-policy-form'
import { BookingSummary } from './booking-summary'
import { BookingPicker } from './booking-picker'
import type { ServiceType } from '@/lib/spaces/booking'

// LIVE-3887: the booking surfaces show what the owner set. A price (set or starting) on the service list and
// the details column, any 5 minute length in the owner form, and the policy at the confirm step.

const svc = (over: Partial<ServiceType>): ServiceType =>
  ({ id: 'svc-cut', name: 'Cut', description: null, durationMinutes: 40, priceCents: null, active: true, sortOrder: 0, questions: [], productId: null, location: null, minNoticeMinutes: null, bookingWindowDays: null, ...over }) as ServiceType

const cut = svc({ priceCents: 6500, priceMode: 'shown' })
const color = svc({ id: 'svc-color', name: 'Color', durationMinutes: 135, priceCents: 12000, priceMode: 'from' })
const consult = svc({ id: 'svc-consult', name: 'Consult', durationMinutes: 15 })

describe('prices on the booking pages (LIVE-3887)', () => {
  it('lists a set price, a starting price and no price', () => {
    const html = renderToStaticMarkup(<BookingServiceMember spaceId="s1" services={[cut, color, consult]} timezone="America/Los_Angeles" guest={{ slug: 'shearkarma' }} />)
    const prices = [...html.matchAll(/data-service-price="true">([^<]*)</g)].map((m) => m[1])
    expect(prices).toEqual(['$65', 'From $120'])
  })

  it('shows the price in the details column', () => {
    expect(renderToStaticMarkup(<BookingSummary service={color} />)).toContain('From $120')
    expect(renderToStaticMarkup(<BookingSummary service={consult} />)).not.toContain('data-service-price')
  })
})

describe('the owner services form (LIVE-3887)', () => {
  const html = renderToStaticMarkup(<BookingServiceTypesForm spaceId="s1" slug="shearkarma" initialServices={[cut, color]} paymentsOn />)

  it('takes any length as a number in 5 minute steps, not a short list', () => {
    const lengths = [...html.matchAll(/<input[^>]*data-service-length="true"[^>]*>/g)].map((m) => m[0])
    expect(lengths).toHaveLength(2)
    expect(lengths[0]).toContain('type="number"')
    expect(lengths[0]).toContain('min="5"')
    expect(lengths[0]).toContain('max="480"')
    expect(lengths[0]).toContain('step="5"')
    expect(lengths[1]).toContain('value="135"')
    expect(html).toContain('Runs 2 hours 15 minutes.')
  })

  it('carries each price and how it works', () => {
    const prices = [...html.matchAll(/<input[^>]*data-service-price="true"[^>]*>/g)].map((m) => m[0])
    expect(prices[0]).toContain('value="65"')
    expect(prices[1]).toContain('value="120"')
    expect(html).toContain('Starting price, shown as From')
    // A set price on a Space with payments on can be taken at booking; a starting price never offers it.
    expect(html.match(/Take payment when they book/g)).toHaveLength(1)
  })

  it('does not offer payment at booking while the Space has payments off', () => {
    expect(renderToStaticMarkup(<BookingServiceTypesForm spaceId="s1" slug="shearkarma" initialServices={[cut]} />)).not.toContain('Take payment when they book')
  })
})

describe('the booking policy (LIVE-3887)', () => {
  const at = new Date(Date.now() + 3 * 86_400_000).toISOString()
  const slots = [{ startsAt: at, endsAt: new Date(Date.parse(at) + 40 * 60_000).toISOString() }]
  const policy = 'Cancel 24 hours ahead.\nNo-shows pay in full.'
  const picker = (p: string | null) =>
    renderToStaticMarkup(<BookingPicker spaceId="s1" slots={slots as never} spaceTimezone="America/Los_Angeles" guest={{ slug: 'shearkarma' }} initialStartsAt={at} policy={p} />)

  it('is shown at the confirm step, above the button', () => {
    const html = picker(policy)
    expect(html).toContain('data-booking-policy')
    expect(html).toContain('Cancel 24 hours ahead.')
    expect(html.indexOf('data-booking-policy')).toBeLessThan(html.indexOf('Confirm booking'))
  })

  it('is left out when the owner wrote none', () => {
    expect(picker(null)).not.toContain('data-booking-policy')
    expect(picker('  ')).not.toContain('data-booking-policy')
  })

  it('has an owner field with its text', () => {
    const html = renderToStaticMarkup(<BookingPolicyForm spaceId="s1" initial={policy} />)
    expect(html).toContain('Cancel 24 hours ahead.')
    expect(html).toContain('Save policy')
  })
})
