import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { SponsorAgreementItem } from '@/lib/hunts/sponsor-admin'

vi.mock('@/app/(main)/hunts/finance/actions', () => ({
  approveSponsorAgreementAction: vi.fn(), issueSponsorInvoiceAction: vi.fn(), proposeSponsorAgreementAction: vi.fn(), voidSponsorAgreementAction: vi.fn(),
}))
vi.mock('@/lib/hunts/commerce-store', () => ({ db: vi.fn() }))

import { HuntSponsorAgreementsPanel } from './sponsor-agreements-panel'

const agreement = (over: Partial<SponsorAgreementItem>): SponsorAgreementItem => ({
  id: 'a1', huntId: 'h1', huntTitle: 'north-county', sponsorLabel: 'Harbor Bank', threshold: 50, capCents: 250000, pledgeCentsPerPerson: 500,
  status: 'draft', approvedAt: null, settlement: null, ...over,
})

it('offers approval on a draft and the invoice only once an approved amount is owed and not yet sent', () => {
  const html = renderToStaticMarkup(<HuntSponsorAgreementsPanel said={null} agreements={[
    agreement({}),
    agreement({ id: 'a2', status: 'active', approvedAt: '2026-11-30T18:00:00Z', settlement: { id: 's2', amountCents: 120000, status: 'invoiced', invoiceRef: null } }),
    agreement({ id: 'a3', status: 'active', approvedAt: '2026-11-30T18:00:00Z', settlement: { id: 's3', amountCents: 120000, status: 'invoiced', invoiceRef: 'in_1' } }),
  ]} />)
  expect(html.match(/>Approve</g)).toHaveLength(1)
  expect(html.match(/Send the invoice/g)).toHaveLength(1)
  // A sent invoice cannot be voided here.
  expect(html.match(/>Void</g)).toHaveLength(2)
  expect(html).toContain('$5 per finisher once 50 finish, up to $2,500.')
  expect(html).toContain('$1,200 owed. No invoice sent yet.')
  expect(html).toContain('$1,200 owed. Invoice sent, waiting for payment.')
})

it('says what happened in plain words and ignores an answer it does not know', () => {
  expect(renderToStaticMarkup(<HuntSponsorAgreementsPanel said="already_invoiced" agreements={[]} />)).toContain('That invoice already went out. Void it in Stripe instead.')
  expect(renderToStaticMarkup(<HuntSponsorAgreementsPanel said="<script>" agreements={[]} />)).not.toContain('role="status"')
  expect(renderToStaticMarkup(<HuntSponsorAgreementsPanel said={null} agreements={[]} />)).toContain('No Trail has a sponsor yet.')
})
