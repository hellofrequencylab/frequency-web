import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireAdmin } from '@/lib/admin/guard'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { reconciliationReader } from '@/lib/hunts/finance-store'
import { HuntReconciliationPage } from '@/components/hunts/reconciliation-page'
import { HuntGiftAsksPanel } from '@/components/hunts/gift-asks-panel'
import { listGiftAsks } from '@/lib/hunts/gift-admin'
import { HuntSponsorAgreementsPanel } from '@/components/hunts/sponsor-agreements-panel'
import { listSponsorAgreements } from '@/lib/hunts/sponsor-admin'
import { HuntSalesSwitch } from '@/components/hunts/sales-switch'
import { HuntUnitRefundForm } from '@/components/hunts/unit-refund-form'
import { commerceSalesOpen } from '@/lib/hunts/pass-gate'

// HUNT FINANCE (FH-040): the reconciling view. Dark until HUNTS_COMMERCE_ENABLED is on (404 like a page
// that does not exist), then platform staff only. The scope is resolved here from the session and handed
// to the reader, which applies it on every read and returns a redacted projection (a hash, never a raw
// source id). A space-owner scope is a later step; until then only staff see any row.
export const metadata: Metadata = { title: 'Hunt reconciliation', robots: { index: false } }
export const dynamic = 'force-dynamic'

export default async function HuntFinancePage({ searchParams }: { searchParams: Promise<{ gift?: string | string[]; sponsor?: string | string[] }> }) {
  if (!huntSwitchOn('commerce')) notFound()
  await requireAdmin('admin')
  const open = await commerceSalesOpen().catch(() => true)
  // FH-046T: the gift asks panel is its own expansion; off, the page is as it was.
  const giftAsks = huntSwitchOn('gifts') ? await listGiftAsks().catch(() => null) : null
  // FH-047T: the sponsor panel is its own expansion, dark until the legal and finance sign-off (FH-045S).
  const sponsors = huntSwitchOn('sponsors') ? await listSponsorAgreements().catch(() => null) : null
  const { gift, sponsor } = await searchParams
  return (
    <>
      <HuntReconciliationPage scope={{ role: 'platform-admin' }} reader={reconciliationReader} />
      <HuntSalesSwitch open={open} />
      <HuntUnitRefundForm />
      {giftAsks && <HuntGiftAsksPanel asks={giftAsks} said={typeof gift === 'string' ? gift : null} />}
      {sponsors && <HuntSponsorAgreementsPanel agreements={sponsors} said={typeof sponsor === 'string' ? sponsor : null} />}
    </>
  )
}
