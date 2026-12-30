// Exercise real interactive payment components. All payment, routing and analytics boundaries are inert.
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const path = '/store/print?origin=gallery'
const { window } = new JSDOM('<main></main>', { url: 'https://shop.invalid' + path })
const { document } = window
const errors = []
window.addEventListener('error', event => errors.push(event.message))
const globals = { window, document, FormData: window.FormData, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true }
const original = Object.getOwnPropertyDescriptors(globalThis)
Object.assign(globalThis, globals)
const { createRoot } = await import('react-dom/client')
const { createElement: h, act } = React
const root = createRoot(document.querySelector('main'))
const gifts = [], guests = [], settled = []
const session = id => ({ clientSecret: 'mock_' + id, sessionId: 'cs_' + id })
const noop = () => null
const common = {
  react: React, 'react/jsx-runtime': jsx,
  'lucide-react': { ArrowRight: noop, Loader2: noop, ShoppingBag: noop },
  '@/lib/commerce/types': load('lib/commerce/types.ts'),
  '@/components/ui/field': { Input: 'input', Label: 'label', Textarea: 'textarea' },
  '@/components/ui/button': { Button: 'button', buttonClasses: () => '' },
  '@/lib/billing/stripe-browser': { warmStripeBrowser: noop },
  '@/components/billing/checkout-panel': {
    __esModule: true,
    default: ({ clientSecret, priceLabel, onFellBack, onPaid }) =>
      h('section', { 'data-session': clientSecret, 'data-price': priceLabel },
        h('button', { onClick: onFellBack }, 'Simulate fallback'),
        h('button', { onClick: onPaid }, 'Simulate success')),
  },
}
const { DonateForm } = load('components/spaces/donations/donate-form.tsx', {
  ...common,
  '@/lib/action-result': load('lib/action-result.ts'),
  '@/components/ui/chip': { chipClasses: () => '' },
  '@/lib/billing/donation-actions': {
    startSpaceDonationCheckout: async (...args) => {
      gifts.push(args)
      return args[3]?.forceHosted ? { error: 'offline' } : { data: session('gift' + gifts.length) }
    },
    settleDonationAction: async id => settled.push(id),
  },
})
const { BuyButton } = load('app/(main)/marketplace/buy-button.tsx', {
  ...common,
  'next/navigation': { useRouter: () => ({ push: () => assert.fail('unexpected navigation') }) },
  'next/link': { __esModule: true, default: 'a' },
  '@/components/marketplace/order-handover': { OrderHandover: noop },
  '@/components/analytics/track-provider': { trackClient: noop },
  './commerce-actions': {
    startCheckoutAction: async () => ({ signInRequired: true }),
    startGuestCheckoutAction: async data => {
      guests.push(data)
      return data.forceHosted ? { error: 'offline' } : session('shop' + guests.length)
    },
    settleCommerceOrderAction: async id => { settled.push(id); return {} },
  },
})
const { VariantPicker } = load('components/marketplace/variant-picker.tsx', {
  ...common,
  '@/components/ui/select': { Select: 'select' },
  '@/app/(main)/marketplace/add-to-cart-button': { AddToCartButton: noop },
  '@/app/(main)/marketplace/buy-button': { BuyButton },
})
const select = selector => document.querySelector(selector)
const button = name => [...document.querySelectorAll('button')].find(b => b.textContent.startsWith(name))
const press = name => act(async () => { assert.ok(button(name), name); button(name).click() })
const change = (selector, value) => act(async () => {
  const control = select(selector)
  assert.ok(control, selector)
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(control), 'value').set.call(control, value)
  control.dispatchEvent(new window.Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
})
function panel(id, price) {
  const panels = [...document.querySelectorAll('[data-session]')]
  assert.deepEqual(panels.map(p => [p.dataset.session, p.dataset.price]), id ? [['mock_' + id, price]] : [])
}
try {
  await act(async () => root.render(h(DonateForm, { spaceId: 'studio', suggestedAmountsCents: [1000, 2000], idPrefix: 'give' })))
  await change('#give-custom', '14.25')
  await change('#give-note', 'From our group')
  await press('Give')
  panel('gift1', '$14.25')
  for (const field of [select('#give-custom'), select('#give-note'), button('$20'), button('Give')]) assert.ok(field.disabled)
  await press('$20')
  await press('Give')
  assert.equal(gifts.length, 1)
  await press('Simulate fallback')
  panel()
  assert.deepEqual(gifts[1].slice(0, 3), ['studio', 1425, 'From our group'])
  assert.equal(gifts[1][3].forceHosted, true)
  assert.ok(select('[role=alert]'))
  assert.equal(button('Give').disabled, false)
  await press('Give')
  panel('gift3', '$14.25')
  await press('Simulate success')
  assert.deepEqual(settled, ['cs_gift3'])

  const variants = ['mini', 'large'].map((id, i) => ({ id, name: id, priceCents: 1100 + i * 400, stock: 2, active: true }))
  await act(async () => root.render(h(VariantPicker, { productId: 'print', priceCents: 1100, currency: 'usd', variants })))
  await press('Buy now')
  assert.equal(select('a').getAttribute('href'), '/sign-in?next=' + encodeURIComponent(path))
  const email = 'visitor@example.invalid'
  await change('input[type=email]', email)
  await press('Continue to payment')
  panel('shop1', '$11.00')
  assert.ok(button('Buy now').disabled)
  await press('Buy now')
  assert.equal(guests.length, 1)
  await press('Simulate fallback')
  panel()
  assert.equal(guests[1].forceHosted, true)
  assert.equal(select('input[type=email]').value, email)
  await press('Continue to payment')
  panel('shop3', '$11.00')
  for (const record of guests) assert.deepEqual([record.productId, record.variantId, record.email], ['print', 'mini', email])
  await change('select', 'large')
  panel()
  await press('Buy now')
  await change('input[type=email]', email)
  await press('Continue to payment')
  panel('shop4', '$15.00')
  assert.equal(guests[3].variantId, 'large')
  await press('Simulate success')
  assert.deepEqual(settled, ['cs_gift3', 'cs_shop4'])
  assert.deepEqual(errors, [])
  console.log('LIVE-5012 passed. Donation and guest retries preserve details and bind confirmation to the active session.')
} finally {
  act(() => root.unmount())
  window.close()
  for (const name of Object.keys(globals)) {
    if (original[name]) Object.defineProperty(globalThis, name, original[name])
    else delete globalThis[name]
  }
}
