import { expect, it, vi } from 'vitest'
vi.mock('@/app/(main)/spaces/[slug]/manage/layout/domain-purchase-actions', () => ({
  searchDomainToBuy: vi.fn(), startDomainPurchaseCheckout: vi.fn(), settleDomainPurchaseAction: vi.fn(),
}))
import { domainOutcome } from './domain-buy-panel'

it('never says a refunded or failed domain is on its way', () => {
  expect(domainOutcome('ada.com', 'refunded').body).toContain('refunded')
  expect(domainOutcome('ada.com', 'failed').body).toContain('do not pay again')
  for (const s of ['refunded', 'failed']) expect(domainOutcome('ada.com', s).title).not.toContain('on its way')
  for (const s of ['registered', 'ordered', 'purchasing', null]) expect(domainOutcome('ada.com', s).title).toContain('on its way')
})
