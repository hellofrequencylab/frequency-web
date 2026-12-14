import Link from 'next/link'
import { Tile, MiniGrid, MiniStat } from '@/components/admin/dash'
import { readPaymentTrouble } from './reads'
import type { CardPanel } from './types'

/** Payment trouble: failed payments and disputes Stripe reported in the last seven days. */
export const PaymentsTroubleCard: CardPanel = async ({ ctx }) => {
  // Only the Janitor can open /admin/payments (janitor-only page), so nobody else gets a link that bounces.
  const open = ctx.webRole === 'janitor'
  const { failed, disputes } = await readPaymentTrouble()
  return (
    <Tile label="Payment trouble" caption="Last seven days.">
      <MiniGrid>
        <MiniStat value={failed.toLocaleString()} label="Failed payments" tone={failed ? 'bad' : 'good'} href={open ? '/admin/payments' : undefined} />
        <MiniStat value={disputes.toLocaleString()} label="Disputes" tone={disputes ? 'bad' : 'good'} href={open ? '/admin/payments' : undefined} />
      </MiniGrid>
      {open && <Link href="/admin/payments" className="mt-3 inline-block text-meta font-semibold text-primary-strong hover:underline">Open Payments</Link>}
    </Tile>
  )
}
