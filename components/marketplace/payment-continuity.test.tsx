// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CommerceVariant } from '@/lib/commerce/types'
import { DonateForm } from '@/components/spaces/donations/donate-form'
import { VariantPicker } from './variant-picker'

const api = vi.hoisted(() => ({
  gift: vi.fn(), settleGift: vi.fn(), buy: vi.fn(), guest: vi.fn(), settle: vi.fn(),
}))
vi.mock('@/lib/billing/donation-actions', () => ({ startSpaceDonationCheckout: api.gift, settleDonationAction: api.settleGift }))
vi.mock('@/app/(main)/marketplace/commerce-actions', () => ({
  startCheckoutAction: api.buy, startGuestCheckoutAction: api.guest, settleCommerceOrderAction: api.settle,
}))
vi.mock('@/app/(main)/marketplace/add-to-cart-button', () => ({ AddToCartButton: () => null }))
vi.mock('@/lib/billing/stripe-browser', () => ({ warmStripeBrowser: vi.fn() }))
vi.mock('@/components/analytics/track-provider', () => ({ trackClient: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/components/billing/checkout-panel', () => ({
  default: (props: { priceLabel: string; onFellBack: () => void; onPaid: () => void }) =>
    <section data-payment={props.priceLabel}>
      <button onClick={props.onFellBack}>Fallback</button>
      <button onClick={props.onPaid}>Paid</button>
    </section>,
}))

let root: ReturnType<typeof createRoot>
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.resetAllMocks()
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
const button = (text: string) => Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes(text))!
const press = async (text: string) => act(async () => button(text).click())
const type = async (selector: string, text: string) => act(async () => {
  const input = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, text)
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
const mountGift = () => act(async () => {
  root.render(<DonateForm spaceId="studio" suggestedAmountsCents={[1000, 2000]} idPrefix="gift" />)
})
const mountShop = () => act(async () => {
  const variants = ['small', 'large'].map((id, i) => ({
    id, name: id, priceCents: 1000 + i * 500, active: true, stock: 1,
    productId: 'book', options: {}, sku: null, sortOrder: i,
  })) as CommerceVariant[]
  root.render(<VariantPicker productId="book" variants={variants} currency="usd" priceCents={1000} />)
})
const session = { clientSecret: 'fixture-only', sessionId: 'cs_fixture' }

it('keeps the donor’s amount and note through the hosted fallback, then lets them retry after failure', async () => {
  api.gift.mockResolvedValueOnce({ data: session }).mockResolvedValueOnce({ error: 'offline' })
  await mountGift()
  await type('#gift-custom', '12.50')
  await type('#gift-note', 'From us')
  await press('Give')
  expect(document.querySelector('[data-payment]')?.getAttribute('data-payment')).toBe('$12.50')
  await press('$20')
  await press('Give')
  expect(api.gift).toHaveBeenCalledTimes(1)
  expect(document.querySelector('#gift-custom')?.matches(':disabled')).toBe(true)
  expect(document.querySelector('#gift-note')?.matches(':disabled')).toBe(true)
  await press('Fallback')
  expect(api.gift).toHaveBeenLastCalledWith('studio', 1250, 'From us', expect.objectContaining({ forceHosted: true }))
  expect(document.querySelector('[role=alert]')).toBeTruthy()
  expect(button('Give').disabled).toBe(false)
})

it('settles a gift against exactly the session the donor saw', async () => {
  api.gift.mockResolvedValue({ data: session })
  await mountGift()
  await press('Give')
  await press('Paid')
  expect(api.settleGift).toHaveBeenCalledWith('cs_fixture')
})

it('retains the listing sign-in link and guest address, and never carries a card form to another option', async () => {
  history.replaceState(null, '', '/store/book?source=event')
  api.buy.mockResolvedValue({ signInRequired: true })
  api.guest.mockResolvedValueOnce(session).mockResolvedValueOnce({ error: 'offline' })
  await mountShop()
  await press('Buy now')
  expect(document.querySelector('a')?.getAttribute('href')).toBe('/sign-in?next=' + encodeURIComponent('/store/book?source=event'))
  await type('input[type=email]', 'reader@example.org')
  await press('Continue to payment')
  expect(api.guest).toHaveBeenCalledWith(expect.objectContaining({ productId: 'book', variantId: 'small', email: 'reader@example.org' }))
  expect(document.querySelector('[data-payment]')?.getAttribute('data-payment')).toBe('$10.00')
  expect(button('Buy now').disabled).toBe(true)
  await press('Fallback')
  expect(api.guest).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'reader@example.org', variantId: 'small', forceHosted: true }))
  expect(document.querySelector<HTMLInputElement>('input[type=email]')?.value).toBe('reader@example.org')
  api.guest.mockResolvedValueOnce(session)
  await press('Continue to payment')
  expect(document.querySelector('[data-payment]')).toBeTruthy()
  await act(async () => {
    const select = document.querySelector('select')!
    select.value = 'large'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(document.querySelector('[data-payment]')).toBeNull()
  expect(document.body.textContent).toContain('$15.00')
})
