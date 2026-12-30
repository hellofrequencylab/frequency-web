import { createHmac, timingSafeEqual } from 'node:crypto'

// OPENNODE (LIVE-4985). Bitcoin on the Space's OWN OpenNode account. Three calls, all with that
// account's API key (accounts.ts opens it, sealed at rest):
//   createCharge   POST /v1/charges    a dollar-priced invoice; the buyer pays on OpenNode's hosted page
//   fetchCharge    GET  /v1/charge/:id the gateway's own word on a charge, re-read before anything settles
//   verifyOpenNodeSignature  the webhook signature: HMAC-SHA256(key = API key, message = charge id), hex
// https://developers.opennode.com/docs/creating-a-charge and /docs/charges-webhooks.
//
// No SDK: three fetches are smaller than the package and keep the key in one place.

const API = 'https://api.opennode.com/v1'
const TIMEOUT_MS = 10_000

/** OpenNode charge statuses. `paid` is the only one that settles; `expired` and `failed` cancel. */
type ChargeStatus = 'unpaid' | 'processing' | 'paid' | 'underpaid' | 'refunded' | 'expired' | 'failed'

interface OpenNodeCharge {
  id: string
  status: ChargeStatus | string
  orderId: string | null
  /** The dollar value OpenNode priced the invoice at, in cents (from `fiat_value`). */
  fiatCents: number | null
  currency: string | null
  hostedCheckoutUrl: string | null
}

function parseCharge(raw: unknown): OpenNodeCharge | null {
  const d = (raw as { data?: Record<string, unknown> } | null)?.data
  if (!d || typeof d.id !== 'string' || !d.id) return null
  const fiat = typeof d.fiat_value === 'number' ? d.fiat_value : typeof d.fiat_value === 'string' ? Number(d.fiat_value) : NaN
  return {
    id: d.id,
    status: typeof d.status === 'string' ? d.status : 'unpaid',
    orderId: typeof d.order_id === 'string' ? d.order_id : null,
    fiatCents: Number.isFinite(fiat) ? Math.round(fiat * 100) : null,
    currency: typeof d.currency === 'string' ? d.currency.toLowerCase() : null,
    hostedCheckoutUrl: typeof d.hosted_checkout_url === 'string' && d.hosted_checkout_url.startsWith('https://') ? d.hosted_checkout_url : null,
  }
}

export async function createCharge(apiKey: string, input: {
  amountCents: number
  currency: string
  orderId: string
  description: string
  callbackUrl: string
  successUrl: string
  customerEmail: string | null
}): Promise<OpenNodeCharge | null> {
  try {
    const res = await fetch(`${API}/charges`, {
      method: 'POST',
      headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        amount: (input.amountCents / 100).toFixed(2),
        currency: input.currency.toUpperCase(),
        order_id: input.orderId,
        description: input.description.slice(0, 200),
        callback_url: input.callbackUrl,
        success_url: input.successUrl,
        // An hour to pay. A lapsed invoice expires and the webhook cancels its order.
        ttl: 60,
        ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) return null
    return parseCharge(await res.json())
  } catch {
    return null
  }
}

export async function fetchCharge(apiKey: string, chargeId: string): Promise<OpenNodeCharge | null> {
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(chargeId)) return null
  try {
    const res = await fetch(`${API}/charge/${chargeId}`, {
      headers: { Authorization: apiKey, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
    if (!res.ok) return null
    return parseCharge(await res.json())
  } catch {
    return null
  }
}

/** PURE. True only when `hashed` is HMAC-SHA256(apiKey, chargeId) in hex, compared in constant time. */
export function verifyOpenNodeSignature(apiKey: string, chargeId: string, hashed: string): boolean {
  if (!apiKey || !chargeId || !/^[a-f0-9]{64}$/i.test(hashed)) return false
  const expected = createHmac('sha256', apiKey).update(chargeId).digest()
  const given = Buffer.from(hashed, 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}
