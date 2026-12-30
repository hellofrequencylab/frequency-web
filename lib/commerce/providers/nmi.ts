import { createHmac, timingSafeEqual } from 'node:crypto'

// NMI (LIVE-4984). Cards on the Space's OWN high-risk merchant account, through the NMI gateway.
// Three pieces, all keyed by that account's own keys (accounts.ts opens them, sealed at rest):
//   collectjs           Collect.js draws the card fields in NMI-hosted iframes on /orders/pay/<id> and
//                       hands back a one-time payment_token. Card data never reaches Frequency.
//   saleWithToken       POST /api/transact.php type=sale with the private security key and that token
//   verifyNmiSignature  the webhook signature: Webhook-Signature `t=<nonce>,s=<hex>`,
//                       HMAC-SHA256(key = the account's webhook signing key, message = `<nonce>.<raw body>`)
// https://docs.nmi.com/reference (Payment API, Collect.js, Webhooks).
//
// No SDK: one POST and one HMAC are smaller than a package and keep the keys in one place.

/** The Collect.js script. The tokenization key on its tag is the account's PUBLIC key. */
export const COLLECTJS_SRC = 'https://secure.nmi.com/token/Collect.js'

const TRANSACT = 'https://secure.nmi.com/api/transact.php'
const TIMEOUT_MS = 20_000

type SaleResult =
  | { kind: 'approved'; transactionId: string }
  | { kind: 'declined'; message: string }
  /** No answer we can trust: the card may or may not have been charged. Never retry blindly. */
  | { kind: 'unknown' }

/** A plain sentence from the gateway's response text, never more than a line and never markup. */
function plain(text: string | null): string {
  const t = (text ?? '').replace(/[^\w .,'-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  return t || 'The card was declined.'
}

/** Read transact.php's answer: a form-encoded body where response 1 = approved, 2 = declined, 3 = error. */
function parseSaleResponse(body: string): SaleResult {
  const r = new URLSearchParams(body)
  const code = r.get('response')
  const txn = (r.get('transactionid') ?? '').trim()
  if (code === '1' && /^\d{4,40}$/.test(txn)) return { kind: 'approved', transactionId: txn }
  if (code === '2') return { kind: 'declined', message: plain(r.get('responsetext')) }
  // 3 is a gateway error: NMI may still have charged the card, so it is never a safe decline.
  return { kind: 'unknown' }
}

export async function saleWithToken(securityKey: string, input: {
  amountCents: number
  currency: string
  orderId: string
  paymentToken: string
  email: string | null
}): Promise<SaleResult> {
  const body = new URLSearchParams({
    security_key: securityKey,
    type: 'sale',
    amount: (input.amountCents / 100).toFixed(2),
    currency: input.currency.toUpperCase(),
    payment_token: input.paymentToken,
    // The order id rides the sale, so the webhook and the nightly match (LIVE-4986) can find it.
    orderid: input.orderId,
  })
  if (input.email) body.set('email', input.email)
  try {
    const res = await fetch(TRANSACT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) return { kind: 'unknown' }
    return parseSaleResponse(await res.text())
  } catch {
    return { kind: 'unknown' }
  }
}

async function transact(fields: Record<string, string>): Promise<SaleResult> {
  try {
    const res = await fetch(TRANSACT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) return { kind: 'unknown' }
    return parseSaleResponse(await res.text())
  } catch {
    return { kind: 'unknown' }
  }
}

/**
 * Give a card sale back in full (LIVE-4986). A settled sale is refunded; NMI refuses a refund on one that
 * has not settled yet (same day), so a declined refund is retried once as a void, which cancels it before
 * it settles. 'unknown' = no trustworthy answer: the caller never retries blindly.
 */
export async function refundCardSale(securityKey: string, transactionId: string, amountCents: number): Promise<SaleResult> {
  if (!/^\d{4,40}$/.test(transactionId) || !Number.isInteger(amountCents) || amountCents < 1) return { kind: 'declined', message: 'This sale cannot be refunded here.' }
  const amount = (amountCents / 100).toFixed(2)
  const refund = await transact({ security_key: securityKey, type: 'refund', transactionid: transactionId, amount })
  if (refund.kind !== 'declined') return refund
  const voided = await transact({ security_key: securityKey, type: 'void', transactionid: transactionId, void_reason: 'user_cancel' })
  return voided.kind === 'declined' ? refund : voided
}

/** True only when `header` is a valid signature of `rawBody` under the account's signing key. */
export function verifyNmiSignature(signingKey: string, rawBody: string, header: string | null): boolean {
  if (!signingKey || !header) return false
  const parts = Object.fromEntries(header.split(',').map((p) => {
    const i = p.indexOf('=')
    return [p.slice(0, i).trim(), p.slice(i + 1).trim()]
  }))
  const nonce = parts.t
  const sig = parts.s
  if (!nonce || !sig || !/^[0-9a-f]+$/i.test(sig)) return false
  const want = createHmac('sha256', signingKey).update(`${nonce}.${rawBody}`).digest()
  const got = Buffer.from(sig, 'hex')
  return got.length === want.length && timingSafeEqual(got, want)
}

/** The fields a sale-success event carries that this app acts on. Null for any other event. */
export function parseSaleEvent(raw: unknown): { transactionId: string; orderId: string; amountCents: number | null } | null {
  const e = raw as { event_type?: unknown; event_body?: Record<string, unknown> } | null
  if (e?.event_type !== 'transaction.sale.success' || !e.event_body) return null
  const b = e.event_body
  const txn = typeof b.transaction_id === 'string' || typeof b.transaction_id === 'number' ? String(b.transaction_id) : ''
  const orderId = typeof b.order_id === 'string' ? b.order_id.trim() : ''
  const action = (b.action ?? {}) as Record<string, unknown>
  const amount = Number(action.amount ?? b.requested_amount)
  if (!txn || !orderId) return null
  return { transactionId: txn, orderId, amountCents: Number.isFinite(amount) ? Math.round(amount * 100) : null }
}
