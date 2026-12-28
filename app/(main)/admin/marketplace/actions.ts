'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getCallerProfile } from '@/lib/auth'
import { authorizeAction } from '@/lib/admin/guard'
import { createProduct, setProductStatus, updateProduct, deleteProduct } from '@/lib/commerce/products'
import { refundCommerceOrder } from '@/lib/commerce/checkout'
import { retryOrderTransfer } from '@/lib/commerce/transfer-retry'
import { setOrderFulfillment } from '@/lib/commerce/fulfilment'
import { putBackListing, setReportStatus, takeDownReportedListing, type ReportStatus } from '@/lib/commerce/reports'
import { setDisputeStatus, orderForDispute, claimDisputeResolution, releaseDisputeClaim } from '@/lib/commerce/disputes'
import { payoutsLive } from '@/lib/billing/connect'
import { hideProductReview, unhideProductReview } from '@/lib/commerce/reviews'
import { logAdminAction } from '@/lib/admin/audit'
import { notifyListingRestored } from '@/lib/marketplace/listing-restored-notice'
import { setPlatformFlag } from '@/lib/platform-flags'
import { areaFlagKey, type MarketArea } from '@/lib/marketplace/visibility'
import type { ProductStatus, FulfillmentStatus } from '@/lib/commerce/types'

// Operator actions for the Marketplace admin (Shop catalog, orders, T&S). Platform-staff
// gated (web_role admin/janitor, OR the 'platform' staff domain). The first-party Shop is
// operator-managed; orders/reports are oversight surfaces.

async function requireOperator() {
  await authorizeAction(await getCallerProfile(), 'admin', 'platform')
}

function priceCentsFromForm(v: FormDataEntryValue | null): number {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0
}

/** Create a first-party (platform) Shop product. Lands as a draft; publish to go live. */
export async function createShopProductAction(formData: FormData): Promise<void> {
  await requireOperator()
  const title = String(formData.get('title') ?? '').trim()
  if (!title) return
  const product = await createProduct({
    ownerKind: 'platform',
    vertical: 'shop',
    title,
    description: (formData.get('description') as string) || null,
    category: (formData.get('category') as string) || null,
    priceCents: priceCentsFromForm(formData.get('price')),
    stock: formData.get('stock') ? Number(formData.get('stock')) : null,
  })
  revalidatePath('/admin/marketplace')
  if (product) redirect(`/admin/marketplace/${product.id}`)
}

export async function updateShopProductAction(id: string, formData: FormData): Promise<void> {
  await requireOperator()
  await updateProduct(id, {
    title: String(formData.get('title') ?? '').trim(),
    description: (formData.get('description') as string) || null,
    category: (formData.get('category') as string) || null,
    priceCents: priceCentsFromForm(formData.get('price')),
    stock: formData.get('stock') ? Number(formData.get('stock')) : null,
  })
  revalidatePath('/admin/marketplace')
  revalidatePath(`/admin/marketplace/${id}`)
  redirect('/admin/marketplace')
}

/** Publish / unpublish / archive any catalog product (platform or, for oversight, Space). */
export async function setCatalogStatusAction(id: string, status: ProductStatus): Promise<void> {
  await requireOperator()
  await setProductStatus(id, status)
  revalidatePath('/admin/marketplace')
}

export async function deleteCatalogProductAction(id: string): Promise<void> {
  await requireOperator()
  await deleteProduct(id)
  revalidatePath('/admin/marketplace')
}

/** Refund a paid order (destination charges unwind; platform charges refund normally). */
export async function refundOrderAction(id: string): Promise<void> {
  await requireOperator()
  // refundCommerceOrder reports failure as { error } (payments off, order not found, or a
  // processor error) — throw so the operator sees it instead of a silent "success" that
  // never moved money.
  const res = await refundCommerceOrder(id)
  if (res.error) throw new Error(res.error)
  revalidatePath('/admin/marketplace/orders')
}

/** Send one planned or failed transfer of a split order again (LIVE-624, ADR-1616). Runs the row
 *  through the same idempotent path the reconciler uses; on a row past the attempt ceiling it opens
 *  exactly one more attempt. A refusal is surfaced, the way refundOrderAction does; an attempt that
 *  ran and failed is on the row with its error, which the ledger shows. */
export async function retryOrderTransferAction(transferId: string): Promise<void> {
  await requireOperator()
  const res = await retryOrderTransfer(transferId)
  if (!res.ok) throw new Error(res.error)
  revalidatePath('/admin/marketplace/orders')
}

/** Move a Frequency Store order along the fulfilment ladder (LIVE-606, ADR-1575). Frequency is the
 *  seller on an `owner_kind = 'platform'` order, so platform staff are its fulfilment desk; the
 *  writer binds the update to that owner kind, so a Space's or a maker's order id finds nothing
 *  here (their own doors are their consoles). A refusal is surfaced, the way refundOrderAction does. */
export async function setOrderFulfillmentAction(id: string, status: FulfillmentStatus, formData: FormData): Promise<void> {
  await requireOperator()
  const result = await setOrderFulfillment(
    id,
    { status, carrier: String(formData.get('carrier') ?? ''), tracking: String(formData.get('tracking') ?? '') },
    { kind: 'platform' },
  )
  if (!result.ok) throw new Error(result.error)
  revalidatePath('/admin/marketplace/orders')
  revalidatePath('/orders')
}

/** Move ONE seller's share of a split order along the fulfilment ladder (LIVE-705, ADR-1652). An
 *  operator can mark any share; the writer finds it by the transfer row named here and only on this
 *  order, and rolls the order up once the share has moved. A refusal is surfaced, as above. */
export async function setShareFulfillmentAction(
  orderId: string,
  shareId: string,
  status: FulfillmentStatus,
  formData: FormData,
): Promise<void> {
  await requireOperator()
  const result = await setOrderFulfillment(
    orderId,
    { status, carrier: String(formData.get('carrier') ?? ''), tracking: String(formData.get('tracking') ?? '') },
    { kind: 'operator', shareId },
  )
  if (!result.ok) throw new Error(result.error)
  revalidatePath('/admin/marketplace/orders')
  revalidatePath('/orders')
}

/** Triage a marketplace report (reviewing / actioned / dismissed). */
export async function moderateReportAction(id: string, status: ReportStatus): Promise<void> {
  await requireOperator()
  await setReportStatus(id, status)
  revalidatePath('/admin/marketplace/reports')
}

function revalidateListing(listingId: string) {
  for (const board of ['/classifieds', '/housing']) {
    revalidatePath(board)
    revalidatePath(`${board}/${listingId}`)
  }
  revalidatePath('/admin/marketplace/reports')
}

/** Close a reported Classifieds or Housing listing, settling every open report on it. The lister cannot
 *  reopen it; staff can put it back (putBackListingAction). */
export async function takeDownListingAction(listingId: string): Promise<void> {
  const profile = await getCallerProfile()
  await requireOperator()
  const found = await takeDownReportedListing(listingId)
  if (found) {
    await logAdminAction({ actorId: profile?.id ?? null, action: 'marketplace.listing_taken_down', targetType: 'listing', targetId: listingId })
  }
  revalidateListing(listingId)
}

/** Undo a takedown. The listing returns to the status its lister left it in, so one they had closed stays
 *  closed. `takenDownAt` is the takedown on screen: an old page cannot undo a newer one. */
export async function putBackListingAction(listingId: string, takenDownAt: string): Promise<void> {
  const profile = await getCallerProfile()
  await requireOperator()
  const outcome = await putBackListing(listingId, takenDownAt)
  if (outcome !== 'changed' && outcome !== 'gone') {
    await logAdminAction({ actorId: profile?.id ?? null, action: 'marketplace.listing_put_back', targetType: 'listing', targetId: listingId, detail: { status: outcome } })
    // Only the undo that landed gets here, so the lister hears once however many times it was pressed.
    await notifyListingRestored(listingId, outcome, profile?.id ?? null)
  }
  revalidateListing(listingId)
  redirect(`/admin/marketplace/reports?undo=${outcome}`)
}

/** Advance a dispute to 'reviewing' (an operator picked it up). */
export async function reviewDisputeAction(id: string): Promise<void> {
  await requireOperator()
  await setDisputeStatus(id, 'reviewing')
  revalidatePath('/admin/marketplace/disputes')
}

/** Resolve a dispute. 'resolved_refund' attempts the real refund (refundCommerceOrder) only when
 *  payments are LIVE (payoutsLive: a Stripe key AND host_payouts_enabled); with payments off it records
 *  the resolution and no money moves. 'resolved_denied' just records the decision.
 *
 *  SEC-071: the payments switch used to be only in this comment, so an approval refunded with
 *  host_payouts_enabled off. And the dispute was closed AFTER the refund, so two operators approving at
 *  once could both refund. Now the switch is read here, and the dispute is CLAIMED (compare-and-set out
 *  of the queue) before any money moves: the second approval finds it already resolved and stops. A
 *  refund that fails puts the dispute back in the queue. */
export async function resolveDisputeAction(id: string, outcome: 'refund' | 'deny'): Promise<void> {
  const profile = await getCallerProfile()
  await authorizeAction(profile, 'admin', 'platform')
  const resolvedBy = profile?.id ?? null

  if (outcome === 'refund') {
    const order = await orderForDispute(id)
    const refundable = !!order && (order.status === 'paid' || order.status === 'fulfilled')
    const live = refundable && (await payoutsLive())
    const note = live
      ? 'Approved and refunded.'
      : refundable
        ? 'Approved. No payment was moved (payments are turned off).'
        : 'Approved. There was no settled payment to refund.'
    if (!(await claimDisputeResolution(id, 'resolved_refund', { resolvedBy, resolutionNote: note }))) {
      throw new Error('Another operator already resolved this dispute.')
    }
    if (live && order) {
      const res = await refundCommerceOrder(order.orderId)
      if (res.error) {
        await releaseDisputeClaim(id)
        throw new Error(res.error)
      }
    }
  } else if (!(await claimDisputeResolution(id, 'resolved_denied', { resolvedBy, resolutionNote: 'Reviewed and declined.' }))) {
    throw new Error('Another operator already resolved this dispute.')
  }
  revalidatePath('/admin/marketplace/disputes')
  revalidatePath('/admin/marketplace/orders')
  revalidatePath('/orders')
}

/** Hide a product review (operator moderation; reversible, sets status hidden). */
export async function hideProductReviewAction(id: string): Promise<void> {
  await requireOperator()
  await hideProductReview(id)
  revalidatePath('/admin/marketplace')
  revalidatePath('/admin/marketplace/reviews')
}

/** Un-hide a product review (operator moderation; the reverse of hide). */
export async function unhideProductReviewAction(id: string): Promise<void> {
  await requireOperator()
  await unhideProductReview(id)
  revalidatePath('/admin/marketplace')
  revalidatePath('/admin/marketplace/reviews')
}

/** Publish / hide a whole marketplace area. Hidden = invisible to members (nav + page),
 *  still visible + editable by operators. Audited via setPlatformFlag. */
export async function setAreaVisibilityAction(area: MarketArea, published: boolean): Promise<void> {
  await requireOperator()
  const profile = await getCallerProfile()
  await setPlatformFlag(areaFlagKey(area), published, { changedBy: profile?.id ?? null, source: 'admin' })
  revalidatePath('/admin/marketplace')
  // The shell reads the flag per request, so nav/pages pick it up on the next navigation. The public
  // listing pages and the sitemap are cached, so they are refreshed here.
  if (area === 'market') revalidatePath('/classifieds/[id]', 'page')
  if (area === 'housing') revalidatePath('/housing/[id]', 'page')
  revalidatePath('/sitemap.xml')
}
