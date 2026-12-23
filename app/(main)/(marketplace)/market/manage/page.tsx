import { formatDateMedium } from '@/lib/format-date'
import type { ReactNode } from 'react'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Hammer, Plus, Rocket, PackageX, EyeOff, Pencil } from 'lucide-react'
import { IndexTemplate } from '@/components/templates'
import { resolveIndexHero } from '@/lib/layout/index-hero'
import { EmptyState } from '@/components/ui/empty-state'
import { buttonClasses } from '@/components/ui/button'
import { ConfirmSubmitButton } from '@/components/ui/confirm-submit-button'
import { IconButton } from '@/components/ui/icon-button'
import { getMyProfileId } from '@/lib/auth'
import { listMyMakerProducts } from '@/lib/commerce/products'
import { getConnectStatus, payoutsLive } from '@/lib/billing/connect'
import { payoutPrompt } from '@/lib/billing/payout-prompt'
import { PayoutPromptCard } from '@/components/billing/payout-setup-prompt'
import type { CommerceProduct } from '@/lib/commerce/types'
import { OrderFulfilmentControl } from '@/components/marketplace/order-fulfilment-control'
import { OrderShareNote } from '@/components/marketplace/order-share-note'
import { listOrdersForSeller, type CommerceOrder } from '@/lib/commerce/orders'
import { setMyProductStatusAction, deleteMyProductAction, setMyOrderFulfillmentAction } from '@/app/(main)/marketplace/commerce-actions'

// Seller storefront manager — a maker's own products + payout readiness + recent sales.
// Listing is free; getting paid needs a payout account (Stripe Connect) at /settings/billing.

/** The most sales one read returns. Past it the summary says it covers the latest ones only. */
const SALES_LIMIT = 200

export const dynamic = 'force-dynamic'
export const metadata = { title: 'My storefront' }

function usd(cents: number, currency = 'usd') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100)
}

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', active: 'Live', sold_out: 'Sold out', archived: 'Archived',
}

const ORDER_STATUS_LABEL: Record<string, string> = {
  paid: 'Paid', fulfilled: 'Fulfilled', refunded: 'Refunded', cancelled: 'Cancelled', failed: 'Failed',
}

// One sale, with the seller's fulfilment door under it (LIVE-606). Before this the console summed the
// sales into a count and a gross and listed none of them, so a maker who sold a mug had nowhere to
// say it left. A split order that pays this maker (LIVE-624) is listed as their share: their lines,
// their gross, a share line with the net and the payout state, and a door that moves the maker's own
// share (LIVE-705, ADR-1652: the writer finds it through their transfer row).
function SaleRow({ o }: { o: CommerceOrder }) {
  const when = formatDateMedium(o.paidAt ?? o.createdAt)
  return (
    <div className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-body-sm font-medium text-text">
            {o.items.map((it) => `${it.title}${it.qty > 1 ? ` x${it.qty}` : ''}`).join(', ') || 'Order'}
          </p>
          <p className="text-meta text-muted">
            {when} · {ORDER_STATUS_LABEL[o.status] ?? o.status}
            {o.partialRefundCents ? ` · ${usd(o.partialRefundCents, o.currency)} refunded` : null}
          </p>
        </div>
        <p className="shrink-0 text-body-sm font-semibold text-text">{usd(o.amountCents, o.currency)}</p>
      </div>
      <OrderShareNote order={o} />
      <OrderFulfilmentControl order={o} action={setMyOrderFulfillmentAction.bind(null, o.id)} />
    </div>
  )
}

// A compact icon-only SUBMIT control (the storefront row-actions read as a tight icon
// cluster, not a wrap of labelled buttons). This page is where the density was designed,
// and IconButton was extracted FROM it -- so the shape now comes back the other way: the
// only thing left here is `type="submit"`, because each action is its own server-action
// form. Everything else (the 32px floor, the 44px coarse target, the focus ring, the
// press) belongs to the primitive.
function IconSubmit({ label, children }: { label: string; children: ReactNode }) {
  return (
    <IconButton type="submit" label={label}>
      {children}
    </IconButton>
  )
}

function ProductRow({ p }: { p: CommerceProduct }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 lift-1">
      <div className="min-w-0">
        <Link href={`/market/${p.id}`} className="font-medium text-text hover:text-primary">
          {p.title}
        </Link>
        <p className="text-body-sm text-subtle">
          {usd(p.priceCents, p.currency)} · {STATUS_LABEL[p.status] ?? p.status}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <Link href={`/market/manage/${p.id}`} className={buttonClasses('ghost', 'sm')}>
          <Pencil className="h-4 w-4" aria-hidden /> Edit
        </Link>
        {p.status !== 'active' && (
          <form action={setMyProductStatusAction.bind(null, p.id, 'active')}>
            <IconSubmit label="Publish"><Rocket className="h-4 w-4" /></IconSubmit>
          </form>
        )}
        {p.status === 'active' && (
          <>
            <form action={setMyProductStatusAction.bind(null, p.id, 'sold_out')}>
              <IconSubmit label="Mark sold out"><PackageX className="h-4 w-4" /></IconSubmit>
            </form>
            <form action={setMyProductStatusAction.bind(null, p.id, 'draft')}>
              <IconSubmit label="Unpublish"><EyeOff className="h-4 w-4" /></IconSubmit>
            </form>
          </>
        )}
        <form action={deleteMyProductAction.bind(null, p.id)}>
          <ConfirmSubmitButton label="Delete" confirm={`Delete "${p.title}"? This cannot be undone.`} />
        </form>
      </div>
    </div>
  )
}

export default async function MakerManagePage({ searchParams }: { searchParams: Promise<{ ship?: string }> }) {
  const { ship } = await searchParams
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/market/manage')

  const [products, sales, connect, live] = await Promise.all([
    listMyMakerProducts(profileId),
    listOrdersForSeller(profileId, { limit: SALES_LIMIT }),
    getConnectStatus(profileId),
    payoutsLive(),
  ])
  // What the seller kept: a refunded, cancelled or failed order is not a sale, and a part refund comes off.
  const settled = sales.filter((o) => o.status === 'paid' || o.status === 'fulfilled')
  const salesTotal = settled.reduce((sum, o) => sum + o.amountCents - (o.partialRefundCents ?? 0), 0)
  // The ONE prompt (LIVE-233). Resolved here rather than through <PayoutSetupPrompt> because this
  // page already read the maker's Connect status and the payouts flag for its own use; the pure
  // kernel turns those two reads into the same card every other money path renders.
  const payoutPromptForMaker = payoutPrompt({
    channels: ['orders'],
    status: connect,
    payoutsLive: live,
    relation: 'self',
  })

  const hero = await resolveIndexHero('/market/manage')

  return (
    <IndexTemplate
      {...hero}
      title="My storefront"
      description="Your maker listings, payouts, and sales in one place."
      action={
        <Link href="/market/sell" className={buttonClasses('primary', 'md')}>
          <Plus className="h-4 w-4" aria-hidden />
          List a product
        </Link>
      }
    >
      {/* PAYOUT READINESS. LIVE-233: this was one of four hand-written payout prompts, each with its
          own sentence and each offering a LINK to /settings/billing rather than onboarding. It is now
          the shared prompt, which starts Stripe's hosted form inline and renders NOTHING once the
          maker is ready (the confirmation line it used to show was the only thing lost, and a
          standing "you are fine" banner on a storefront is not worth a row of vertical space). */}
      <PayoutPromptCard prompt={payoutPromptForMaker} className="mb-6" />

      {ship === 'refused' && (
        <p role="alert" className="mb-6 text-body-sm text-danger">
          That shipping step did not save. Check where the order stands below, then try again.
        </p>
      )}

      {sales.length > 0 && (
        <section className="mb-8" aria-labelledby="maker-sales">
          <p id="maker-sales" className="mb-3 text-body-sm text-muted">
            <span className="font-semibold text-text">{settled.length}</span> {settled.length === 1 ? 'sale' : 'sales'} ·{' '}
            <span className="font-semibold text-text">{usd(salesTotal)}</span> after refunds
            {sales.length === SALES_LIMIT && `, from your latest ${SALES_LIMIT} orders`}
          </p>
          <div className="space-y-3">
            {sales.map((o) => (
              <SaleRow key={o.id} o={o} />
            ))}
          </div>
        </section>
      )}

      {products.length === 0 ? (
        <EmptyState
          icon={Hammer}
          variant="first-use"
          title="Nothing listed yet."
          description="List your first product. It shows up in the Market right away."
          action={
            <Link href="/market/sell" className={buttonClasses('primary', 'md')}>
              <Plus className="h-4 w-4" aria-hidden />
              List a product
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {products.map((p) => (
            <ProductRow key={p.id} p={p} />
          ))}
        </div>
      )}
    </IndexTemplate>
  )
}
