import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

vi.mock('./actions', () => ({ answerOffer: vi.fn() }))
import { OfferAnswerForm } from './offer-answer-form'
import { offerConsentWording } from '@/lib/qr/offer-ask-copy'

const draw = (signedIn: boolean) =>
  renderToStaticMarkup(<OfferAnswerForm slug="gift" medium="qr" onward="/q/gift?offer=seen" signedIn={signedIn} consentLabel={offerConsentWording('North Light')} />)

it.each([true, false])('starts the box empty and does not require it (signed in: %s)', (signedIn) => {
  const html = draw(signedIn)
  const box = html.match(/<input[^>]*type="checkbox"[^>]*>/)![0]
  expect(box).not.toMatch(/checked=|required/)
  expect(html).toContain('Yes, North Light can email me news and offers. I can unsubscribe at any time.')
  expect(html).toContain('Open the offer')
  expect(html.includes('type="email"')).toBe(!signedIn)
})
