'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
import { getMyProfileId, getCallerProfile } from '@/lib/auth'
import { rateLimitOk } from '@/lib/rate-limit'
import {
  createProduct,
  setProductStatus,
  updateProduct,
  deleteProduct,
  productOwnerProfileId,
  journeySlugForProduct,
} from '@/lib/commerce/products'
import { createCommerceCheckout, deliveriesForSession, recordCommerceOrderFromSessionId } from '@/lib/commerce/checkout'
import type { OrderDelivery } from '@/lib/commerce/digital-delivery'
import { onPageCheckoutAvailable } from '@/lib/billing/stripe-browser'
import { sellingPriceError } from '@/lib/billing/paid-price-floor'
import { canListNew } from '@/lib/commerce/selling'
import { setOrderFulfillment } from '@/lib/commerce/fulfilment'
import { normalizeCategory, normalizeTags } from '@/lib/commerce/categories'
import { draftListingCopy, type ListingCopy } from '@/lib/ai/listing-copy'
import { safeWritingQuestions } from '@/lib/ai/writing-coach'
import { proposeAndConfirmCreate } from '@/lib/ai/vera/create-entity'
import type { ProductKind, ProductStatus, FulfillmentStatus } from '@/lib/commerce/types'
import {
  MARKETPLACE_ENTRY_COOKIE,
  entryPointFromStamp,
  verifyStamp,
} from '@/lib/commerce/marketplace-entry'

/** Parse a JSON string[] posted in a hidden form field (image paths, tags), tolerating a blank or
 *  malformed value by returning []. Every element is coerced to a trimmed string. */
function parseStringArray(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((v) => String(v).trim()).filter(Boolean) : []
  } catch {
    return []
  }
}

// Commerce actions (Makers + Shop, ADR-39X). Selling = createProduct on the commerce
// core (owner_kind='profile' for a maker); buying = createCommerceCheckout, which mirrors
// tips/tickets (destination charge + application fee) and FAIL-SAFEs to a friendly
// "payments aren't on yet" while billing is disabled — never a half-charge.

export async function createMakerProductAction(formData: FormData): Promise<void> {
  const profile = await getCallerProfile()
  if (!profile) redirect('/sign-in?next=/market/sell')
  // 🔴 SIGNED IN IS THE WHOLE GATE TO LIST. A personal listing stays open on every tier, but since
  // ADR-1709 (LIVE-753) it is an INQUIRY: personal selling is off, so canTakePayments('profile') is
  // false and the buyer messages the maker instead of checking out (lib/commerce/checkout.ts). Taking
  // money for it is what a Business Space is for; tips come with Crew (ADR-1978). A `redirect('/upgrade')` used
  // to stand here and must not come back: the listing is never lost behind a wall, and the sell page
  // offers the upgrade moment beside the price instead. Locked by ./free-seller.test.tsx.
  const profileId = profile.id

  const title = String(formData.get('title') ?? '').trim()
  const priceDollars = Number(formData.get('price'))
  if (!title || !Number.isFinite(priceDollars) || priceDollars < 0) return

  // R3 (Phase 0), fail-closed: an individual ('profile') may list USED only. Listing New is a Business
  // feature, so a 'new' submission is rejected (the form disables it) and sent to the Business path;
  // everything an individual lists stores as 'used'. canListNew is the single source of truth.
  if (String(formData.get('condition') ?? 'used') === 'new' && !canListNew('profile')) redirect('/spaces/new')

  // What kind of thing it is, per the Product manifest's two options (lib/studio/entities/product.ts):
  // something you ship, or something they download. Default-deny to 'physical', which is what
  // createProduct assumed before the Spark could ask. Both land in the Market's `products` group
  // (marketGroupForKind), so this changes what the row SAYS it is, not where it shows.
  const productKind: ProductKind = formData.get('productKind') === 'digital' ? 'digital' : 'physical'

  const description = (formData.get('description') as string) || null
  const category = normalizeCategory(formData.get('category') as string | null)
  // Ordered storage paths from the gallery uploader (cap enforced in createProduct).
  const images = parseStringArray(formData.get('images'))
  const tags = normalizeTags(parseStringArray(formData.get('tags')))
  const priceCents = Math.round(priceDollars * 100)

  // THE GOVERNED WRITE (ADR-988, ADR-1249): the maker filled the listing and tapped List it, so
  // one call proposes, claims and commits through the same writer, and the audit row is written.
  // The seller gate is scoped (signed in is the whole of it, ADR-914), which the layer records
  // and leaves here. A refusal ends the action exactly as a failed write always did.
  const governed = await proposeAndConfirmCreate({
    entity: 'product',
    draft: { title, productKind, description: description ?? '', category: category ?? '', images, tags, priceCents, marketPublished: true },
    rationale: 'Market sell page: the maker filled the listing and tapped List it.',
    commit: async () => {
      const created = await createProduct({
        ownerKind: 'profile',
        ownerProfileId: profileId,
        productKind,
        vertical: 'maker',
        title,
        description,
        category,
        images,
        tags,
        priceCents,
        // Individuals list used items (R3); New is a Business feature, rejected above. A download has no
        // condition at all, so it stores null rather than claiming to be second hand.
        condition: productKind === 'digital' ? null : 'used',
        // A member product IS a Market listing (the maker path implicitly opts into the umbrella, ADR-596).
        marketPublished: true,
      })
      if (!created) throw new Error('Could not list that product.')
      return created
    },
  })
  if ('error' in governed) return
  const product = governed.data

  // A maker listing their piece means it is live to browse immediately. Payouts still
  // require a Connect account + billing enabled before a buyer can actually check out.
  await setProductStatus(product.id, 'active')
  revalidatePath('/market')
  redirect(`/market/${product.id}`)
}

/**
 * Draft the name + details for a member's product with Vera (the Spark's first door, ADR-986). The
 * member-side twin of the Space console's `draftListingCopyAction`: same generator, same voice primer,
 * same usage ledger, and the same shape of gate — the Space twin asks "may you write in this Space",
 * so the member twin asks "are you signed in", which is the whole permission to list (ADR-914).
 *
 * 🔴 This used to demand a PAID tier, for one stated reason: it mirrored the paid gate on creating the
 * product. That gate is gone, so mirroring it would leave a Vera door that silently does nothing for
 * the member who may list. Vera's own spend limit is unchanged and lives where it belongs — the
 * per-feature daily cap inside `draftListingCopy` — and the `vera_unlimited` Crew gate (the repeat)
 * still meters Vera chat. Locked by ./free-seller.test.ts.
 *
 * NEVER throws and never blocks: draftListingCopy falls back to a deterministic draft when Vera is off
 * or over budget, and a signed-out caller gets empty copy (the Spark then leaves its fields alone).
 */
export async function draftMakerProductCopyAction(input: {
  productKind?: ProductKind | null
  seed?: string | null
}): Promise<ListingCopy> {
  const profile = await getCallerProfile()
  if (!profile) return { title: '', description: '' }
  const advice = await draftListingCopy({
    kind: input.productKind === 'digital' ? 'digital' : 'physical',
    seed: input.seed ?? null,
    profileId: profile.id,
  })
  return { title: '', description: '', questions: safeWritingQuestions(advice) }
}

/** Start a one-item checkout for a product (optionally a specific variant). Returns the Stripe Checkout
 *  URL, or a friendly error (payments off / seller not payout-ready). The BuyButton navigates.
 *
 *  The DISCOVERY signal is not an argument (LIVE-220, ADR-1419). `proxy.ts` stamps an httpOnly
 *  cookie when the Market or Journey sales page renders; we read that cookie here. `/store/[id]`
 *  is never stamped, so a seller's own link stays `self` at 0% (ADR-811). A crafted call that
 *  omits a client `entryPoint` used to force that 0% default; it cannot, now, if the buyer
 *  actually viewed the listing on a discovery surface. */
export async function startCheckoutAction(
  productId: string,
  variantId?: string | null,
  /** 🔴 Set by a caller whose on-page form already FAILED, to demand a session it can redirect
   *  to. Without it the fallback re-asks for elements, gets another client secret, finds no `url`
   *  and dead-ends the buyer -- the live 2026-09-15 ticket failure. */
  opts?: { forceHosted?: boolean },
): Promise<{ url?: string; clientSecret?: string; sessionId?: string; collectShipping?: boolean; error?: string; signInRequired?: true }> {
  const buyerProfileId = await getMyProfileId()
  // 🔴 A SIGNED-OUT BUYER GETS A ROUTE, NOT A DEAD STRING. This used to answer `'Sign in to buy.'`
  // and nothing else: the control printed that sentence under itself and the visitor was left to
  // find the sign-in page on their own, then find this product again. That is the wall the events
  // page removed for tickets on exactly the same reasoning (see the signed-out branch of the
  // tickets cascade in app/(main)/events/[slug]/page.tsx) -- on a paid Journey it is the ENTIRE
  // signed-out path, in front of the one thing the page exists to do.
  //
  // The flag rather than a URL, because only the CLIENT knows which page it is on: this action is
  // reached from /market/<id>, /store/<id> and (once the till moves) the Journey itself, and a
  // server action sees no calling path. The control appends its own `?next=`, so the buyer comes
  // back to the page they were reading rather than to a generic listing.
  if (!buyerProfileId) return { error: 'Sign in to buy.', signInRequired: true }
  const stamp = verifyStamp((await cookies()).get(MARKETPLACE_ENTRY_COOKIE)?.value)
  let journeySlug: string | null = null
  if (stamp && !stamp.p.includes(productId) && stamp.j.length > 0) {
    journeySlug = await journeySlugForProduct(productId)
  }
  const r = await createCommerceCheckout({
    buyerProfileId,
    items: [{ productId, variantId: variantId ?? null, qty: 1 }],
    entryPoint: entryPointFromStamp(stamp, productId, journeySlug),
    // Ask for the on-page form only when the browser can actually mount it (LIVE-359).
    ui: opts?.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
  })
  // `orderId` is for the service-booking caller, not the browser; it is dropped here so a buy
  // control cannot come to depend on an internal row id.
  if (r.error) return { error: r.error }
  // `sessionId` rides ALONGSIDE the secret, never instead of it: it is what lets the control settle
  // the purchase from its own success handler instead of waiting on the webhook. See
  // `settleCommerceOrderAction` below.
  if (r.clientSecret) return { clientSecret: r.clientSecret, sessionId: r.sessionId, collectShipping: r.collectShipping }
  return { url: r.url }
}

/** PAY WITH PAYPAL OR VENMO (LIVE-4992). The PayPal button beside Buy: the same one-item order, written for
 *  the Space's OWN PayPal account and paid on /orders/pay/<id>, never Stripe. Signed-in buyers only; the
 *  control sends a signed-out visitor to sign in first, as Buy does. */
// authz-ok: the buyer comes from the session (never an argument) and createCommerceCheckout re-validates the product, its Space and that Space's live PayPal account.
export async function startPayPalCheckoutAction(
  productId: string,
  variantId?: string | null,
): Promise<{ url?: string; error?: string; signInRequired?: true }> {
  const buyerProfileId = await getMyProfileId()
  if (!buyerProfileId) return { error: 'Sign in to buy.', signInRequired: true }
  if (!(await rateLimitOk('paypal_checkout', buyerProfileId, 10, '10 m'))) return { error: 'Easy there. Try again in a moment.' }
  const r = await createCommerceCheckout({
    buyerProfileId,
    items: [{ productId, variantId: variantId ?? null, qty: 1 }],
    paymentProvider: 'paypal',
  })
  if (r.error) return { error: r.error }
  return r.url ? { url: r.url } : { error: 'Could not start PayPal. Please try again.' }
}

/** Local, and deliberately the same shape the other guest doors use (subscribe, rsvp, start).
 *  UX validation only: the SQL and Stripe both re-validate, and this never echoes anything but the
 *  reader's own input back to them. */
const GUEST_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/**
 * THE GUEST DOOR (LIVE-396) — buy without an account, and get it on sign-in.
 *
 * A separate export rather than a widened `startCheckoutAction`, for the reason
 * `startGuestTicket` is separate from `startTicket`: widening the member path would make its
 * `getMyProfileId()` guard conditional, and that guard is what keeps a member's purchase attached
 * to their account. Here it still refuses nobody — it hands off.
 *
 * The door idioms below are the ones pinned in
 * app/(main)/events/[slug]/ticket-actions.guest.test.ts, in the same order and for the same
 * reasons. They are copied deliberately: a second guest door that guards differently is a second
 * door to get wrong.
 *
 * WHAT HAPPENS AFTER THE MONEY. Nothing here grants anything. The order settles with a NULL buyer
 * and `guest_email` set, `enrolByOrder` no-ops on it, and access appears when they sign in with
 * that address and `claim_guest_orders()` attaches it (lib/commerce/claim-guest-orders-on-sign-in.ts).
 * That is why the receipt matters: it is the only thing telling them which address to use.
 */
export async function startGuestCheckoutAction(input: {
  productId: string
  email: string
  variantId?: string | null
  /** Honeypot. A real person never sees this field, so anything in it is a bot. */
  company?: string
  /** 🔴 Set by a caller whose on-page form already FAILED, to demand a session it can redirect to.
   *  Without it the fallback re-asks for elements and dead-ends the buyer — the live 2026-09-15
   *  ticket failure, which cost two Stripe sessions and two pending rows per buyer. */
  forceHosted?: boolean
}): Promise<{ url?: string; clientSecret?: string; sessionId?: string; collectShipping?: boolean; error?: string }> {
  // Silent success for the honeypot, CLAIMING NOTHING. No url, no secret, no error: telling a bot
  // it was caught only teaches it to stop filling the field, and a success that claimed something
  // would tell a human whose browser autofilled a hidden field that they had bought a thing they
  // had not.
  if ((input.company || '').trim() !== '') return {}

  const email = (input.email || '').trim().toLowerCase()

  // Throttle this open, unauthenticated endpoint per IP. Fails CLOSED in production when Upstash is
  // unconfigured (lib/rate-limit.ts), which is the right direction for a door that opens a Stripe
  // session. Runs BEFORE the signed-in check so a caller cannot buy their way past it by holding a
  // session.
  const hdrs = await headers()
  const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
  if (!(await rateLimitOk('commerce_guest_checkout', ip, 5, '10 m'))) {
    return { error: 'Too many requests. Please try again in a few minutes.' }
  }

  // A SIGNED-IN CALLER BUYS AS THEMSELVES. Minting a guest order keyed to a typed address would
  // strand the purchase outside the account they are already holding: absent from their Journeys
  // until they happened to sign in again with the same address. Prefer the identity we can PROVE
  // over the one they typed, and hand off to the member path, which re-reads getMyProfileId itself.
  if (await getMyProfileId()) {
    return startCheckoutAction(input.productId, input.variantId ?? null, {
      forceHosted: input.forceHosted,
    })
  }

  if (!GUEST_EMAIL_RE.test(email)) return { error: 'Please enter a valid email address.' }

  // No entry-point stamp is read here. `entryPointFromStamp` classifies a sale as network-sourced
  // off a cookie the member surfaces set; a signed-out visitor on the public Journey page carries
  // no such stamp, and inventing one would bill a take-rate against provenance nobody recorded.
  // The default (`self`) is the honest classification for a purchase we cannot attribute.
  const r = await createCommerceCheckout({
    guestEmail: email,
    items: [{ productId: input.productId, variantId: input.variantId ?? null, qty: 1 }],
    ui: input.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
  })
  if (r.error) return { error: r.error }
  if (r.clientSecret) return { clientSecret: r.clientSecret, sessionId: r.sessionId, collectShipping: r.collectShipping }
  return { url: r.url }
}

/**
 * Settle a commerce order the moment it is paid ON PAGE, without waiting for the webhook.
 *
 * 🔴 WHY THIS IS NOT OPTIONAL ON A PRICED JOURNEY. The on-page form confirms with
 * `redirect: 'if_required'`, so the common card path never navigates and the success URL carrying
 * `session_id={CHECKOUT_SESSION_ID}` is never visited. Until this existed, the webhook was the only
 * thing that could flip the order to `paid` -- and for a Journey it is also the only thing that
 * calls `enrolByOrder`. A late, retried or misconfigured delivery therefore meant a buyer who had
 * paid $444 and had no access, behind a panel that had already told them they were in.
 *
 * The webhook remains the GUARANTEE; this is the fast path that makes the guarantee usually
 * unnecessary. Both are safe to run: `recordCommerceOrderFromSession` updates
 * `where status = 'pending'`, so whichever arrives second flips nothing and fulfils nothing.
 */
// authz-ok: STRIPE IS THE AUTHORITY, and a session-holder gate would add nothing.
// `recordCommerceOrderFromSessionId` re-fetches the session FROM STRIPE and refuses anything that
// is not `metadata.kind === 'commerce_order'` AND `payment_status === 'paid'`, so the most a caller
// can do with an id that is not theirs is settle a purchase that genuinely happened -- precisely
// what the webhook does, unprompted, seconds later. Nothing is read back but a boolean, and the
// per-IP limiter is what stops that boolean being used to enumerate session ids.
export async function settleCommerceOrderAction(
  sessionId: string,
): Promise<{ settled: boolean; deliveries?: OrderDelivery[] }> {
  if (!sessionId || !sessionId.startsWith('cs_')) return { settled: false }
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  // ⚠️ `whenUnconfigured: 'allow'`, matching `settleTicketAction`, and for the same reason: this
  // runs AFTER a successful charge. Denying it protects nothing (the webhook settles the same
  // session regardless) and only deletes the fast path, silently, wherever the limiter is unwired.
  // A door that takes money fails closed; a reconcile that runs behind one fails open.
  if (!(await rateLimitOk('settle_commerce_order', ip, 30, '1 m', { whenUnconfigured: 'allow' }))) {
    return { settled: false }
  }
  try {
    const settled = await recordCommerceOrderFromSessionId(sessionId)
    // SCAN-1463: hand the buyer what they bought right here (codes, download, link), not only by email.
    const deliveries = await deliveriesForSession(sessionId).catch((err: unknown) => {
      console.error('[commerce] could not read the order hand-over for the confirmation', err)
      return [] as OrderDelivery[]
    })
    return deliveries.length ? { settled, deliveries } : { settled }
  } catch (e) {
    // NEVER fatal to the buyer. They paid; the webhook still owes them the order, and a thrown
    // reconcile must not turn a successful payment into an error screen. Loud, because a swallowed
    // failure here is the invisible regression AGENTS.md names.
    console.error('[commerce] on-page settle failed; the webhook is now the only path', e)
    return { settled: false }
  }
}

// ── Seller (maker) storefront management — owner-gated ────────────────────────────
async function ownsProduct(id: string): Promise<boolean> {
  const profileId = await getMyProfileId()
  if (!profileId) return false
  return (await productOwnerProfileId(id)) === profileId
}

/** Publish / unpublish / mark sold-out / archive one of MY products. */
export async function setMyProductStatusAction(id: string, status: ProductStatus): Promise<void> {
  if (!(await ownsProduct(id))) return
  await setProductStatus(id, status)
  revalidatePath('/market/manage')
  revalidatePath('/market')
  revalidatePath(`/market/${id}`)
}

/** Edit one of MY products (LIVE-4824). Kind, condition and status keep their own rules, so a member can
 *  never turn a used listing into a new one here. Returns the reason when nothing was saved. */
export async function updateMyProductAction(
  id: string,
  _prev: { error?: string; saved?: boolean } | null,
  formData: FormData,
): Promise<{ error?: string; saved?: boolean }> {
  if (!(await ownsProduct(id))) return { error: 'This listing is not yours to edit.' }
  const title = String(formData.get('title') ?? '').trim()
  if (!title) return { error: 'Give it a name.' }
  const price = Number(String(formData.get('price') ?? '').trim() || 0)
  if (!Number.isFinite(price) || price < 0) return { error: 'Enter a price of 0 or more.' }
  try {
    await updateProduct(id, {
      title,
      priceCents: Math.round(price * 100),
      category: normalizeCategory(formData.get('category') as string | null),
      description: String(formData.get('description') ?? '').trim() || null,
      images: parseStringArray(formData.get('images')),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : ''
    // The price floor speaks to the seller; anything else is ours to read, not theirs.
    if (message && message === sellingPriceError(Math.round(price * 100), 'item', null)) return { error: message }
    console.error('[market] listing edit failed', { id, message })
    return { error: 'That did not save. Try again in a moment.' }
  }
  revalidatePath('/market/manage')
  revalidatePath('/market')
  revalidatePath(`/market/${id}`)
  return { saved: true }
}

/** Delete one of MY products. */
export async function deleteMyProductAction(id: string): Promise<void> {
  if (!(await ownsProduct(id))) return
  await deleteProduct(id)
  revalidatePath('/market/manage')
  revalidatePath('/market')
}

/** A maker moves one of their own sales along the fulfilment ladder (LIVE-606, ADR-1575): shipped
 *  with a carrier and tracking number, then delivered, then complete. Signed in is the caller
 *  check; the writer binds the update to owner_profile_id, so another maker's order id finds
 *  nothing. A refusal is logged with the writer's sentence and the console re-renders where the
 *  order stands. */
export async function setMyOrderFulfillmentAction(
  orderId: string,
  status: FulfillmentStatus,
  formData: FormData,
): Promise<void> {
  const profileId = await getMyProfileId()
  if (!profileId) return
  const result = await setOrderFulfillment(
    orderId,
    {
      status,
      carrier: String(formData.get('carrier') ?? ''),
      tracking: String(formData.get('tracking') ?? ''),
    },
    { kind: 'profile', profileId },
  )
  if (!result.ok) {
    console.warn('[market] fulfilment refused', { orderId, status, reason: result.error })
    redirect('/market/manage?ship=refused')
  }
  revalidatePath('/market/manage')
  revalidatePath('/orders')
}
