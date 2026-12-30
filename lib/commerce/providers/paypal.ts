import 'server-only'
import { envFlag, envStringOrNull } from '@/lib/env/string'

// PAYPAL AND VENMO (LIVE-4991, LIVE-4992). Layer 2 of the payment strategy (owner 2026-12-29, "Yes,
// all three layers"). Frequency is a PayPal partner platform: each Space connects its OWN PayPal business
// account through PayPal's seller onboarding, and buyers pay that account directly with PayPal or Venmo.
// Frequency takes no fee (revenue split hold), so orders carry no platform_fees.
//
// Calls, all under Frequency's partner app credentials (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET):
//   createSellerReferral   POST /v2/customer/partner-referrals                  the onboarding link
//   readSellerStatus       GET  /v1/customer/partners/<partner>/merchant-integrations/<merchant>
//   createPayPalOrder      POST /v2/checkout/orders            (acting for the seller: auth assertion)
//   capturePayPalOrder     POST /v2/checkout/orders/<id>/capture
//   verifyPayPalSignature  POST /v1/notifications/verify-webhook-signature   PayPal's own check
//   refundPayPalOrder      GET the order's capture, POST /v2/payments/captures/<id>/refund (LIVE-4986)
// https://developer.paypal.com/docs/multiparty/seller-onboarding/before-payment/ and
// https://developer.paypal.com/docs/multiparty/checkout/immediate-capture
//
// No SDK: a handful of fetches keep the credentials in one place. Every call fails safe (null / false).

const TIMEOUT_MS = 10_000

interface PartnerConfig {
  clientId: string
  clientSecret: string
  partnerMerchantId: string
  bnCode: string
  api: string
}

/** Frequency's partner credentials, or null when any is missing (PayPal is then simply not offered). */
function partnerConfig(): PartnerConfig | null {
  const clientId = envStringOrNull('PAYPAL_CLIENT_ID')
  const clientSecret = envStringOrNull('PAYPAL_CLIENT_SECRET')
  const partnerMerchantId = envStringOrNull('PAYPAL_PARTNER_MERCHANT_ID')
  const bnCode = envStringOrNull('PAYPAL_BN_CODE')
  if (!clientId || !clientSecret || !partnerMerchantId || !bnCode) return null
  const api = envFlag('PAYPAL_LIVE') ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com'
  return { clientId, clientSecret, partnerMerchantId, bnCode, api }
}

/** PayPal is offered only with the rollout switch on AND the partner credentials set. */
export function paypalReady(): boolean {
  return envFlag('PAYPAL_PAYMENTS_ENABLED') && partnerConfig() !== null
}

/** What the browser SDK needs: the public client id and the partner attribution (BN) code. Neither is a secret. */
export function paypalBrowserConfig(): { clientId: string; bnCode: string } | null {
  const cfg = paypalReady() ? partnerConfig() : null
  return cfg ? { clientId: cfg.clientId, bnCode: cfg.bnCode } : null
}

async function accessToken(cfg: PartnerConfig): Promise<string | null> {
  try {
    const res = await fetch(`${cfg.api}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) return null
    const token = ((await res.json()) as { access_token?: unknown }).access_token
    return typeof token === 'string' && token ? token : null
  } catch {
    return null
  }
}

/** The unsigned assertion PayPal reads to act for one seller: base64 header and payload (PayPal's documented form), empty signature. */
function authAssertion(clientId: string, sellerMerchantId: string): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64')
  return `${b64({ alg: 'none' })}.${b64({ iss: clientId, payer_id: sellerMerchantId })}.`
}

/** One partner call. Null when PayPal could not be reached or answered 5xx (the outcome is unknown). */
async function request(
  path: string,
  init: { method: 'GET' | 'POST'; body?: unknown; seller?: string; requestId?: string },
): Promise<{ status: number; json: unknown } | null> {
  const cfg = partnerConfig()
  if (!cfg) return null
  const token = await accessToken(cfg)
  if (!token) return null
  try {
    const res = await fetch(`${cfg.api}${path}`, {
      method: init.method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'PayPal-Partner-Attribution-Id': cfg.bnCode,
        ...(init.seller ? { 'PayPal-Auth-Assertion': authAssertion(cfg.clientId, init.seller) } : {}),
        ...(init.requestId ? { 'PayPal-Request-Id': init.requestId } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status >= 500) return null
    return { status: res.status, json: await res.json().catch(() => null) }
  } catch {
    return null
  }
}

async function call(path: string, init: { method: 'GET' | 'POST'; body?: unknown; seller?: string; requestId?: string }): Promise<unknown | null> {
  const out = await request(path, init)
  return out && out.status >= 200 && out.status < 300 ? out.json : null
}

/** The single-use onboarding link for a Space. tracking_id = the Space id, so the return can be matched. */
export async function createSellerReferral(spaceId: string, returnUrl: string): Promise<string | null> {
  const body = {
    tracking_id: spaceId,
    partner_config_override: { return_url: returnUrl },
    operations: [
      {
        operation: 'API_INTEGRATION',
        api_integration_preference: {
          rest_api_integration: {
            integration_method: 'PAYPAL',
            integration_type: 'THIRD_PARTY',
            third_party_details: { features: ['PAYMENT', 'REFUND'] },
          },
        },
      },
    ],
    products: ['PPCP'],
    legal_consents: [{ type: 'SHARE_DATA_CONSENT', granted: true }],
  }
  const out = (await call('/v2/customer/partner-referrals', { method: 'POST', body })) as { links?: { rel?: string; href?: string }[] } | null
  const href = out?.links?.find((l) => l.rel === 'action_url')?.href
  return typeof href === 'string' && href.startsWith('https://') ? href : null
}

interface SellerStatus {
  merchantId: string
  trackingId: string | null
  /** True only when PayPal says the account can take payments and its email is confirmed. */
  ready: boolean
  email: string | null
}

/** PayPal's own word on a seller's onboarding. Never trust the return URL's query string alone. */
export async function readSellerStatus(merchantId: string): Promise<SellerStatus | null> {
  const cfg = partnerConfig()
  if (!cfg || !/^[A-Z0-9]{8,20}$/.test(merchantId)) return null
  const out = (await call(`/v1/customer/partners/${cfg.partnerMerchantId}/merchant-integrations/${merchantId}`, { method: 'GET' })) as Record<string, unknown> | null
  if (!out || out.merchant_id !== merchantId) return null
  return {
    merchantId,
    trackingId: typeof out.tracking_id === 'string' ? out.tracking_id : null,
    ready: out.payments_receivable === true && out.primary_email_confirmed === true,
    email: typeof out.primary_email === 'string' ? out.primary_email : null,
  }
}

function paypalAmount(cents: number, currency: string) {
  return { currency_code: currency.toUpperCase(), value: (cents / 100).toFixed(2) }
}

/** An order on the seller's account, paid by PayPal or Venmo. Returns PayPal's order id. */
export async function createPayPalOrder(sellerMerchantId: string, input: {
  orderId: string
  amountCents: number
  currency: string
  description: string
}): Promise<string | null> {
  const body = {
    intent: 'CAPTURE',
    // The pay page takes the address itself, and the buyer pays at once (no review step back here).
    application_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' },
    purchase_units: [
      {
        reference_id: input.orderId,
        custom_id: input.orderId,
        description: input.description.slice(0, 127),
        amount: paypalAmount(input.amountCents, input.currency),
        payee: { merchant_id: sellerMerchantId },
      },
    ],
  }
  const out = (await call('/v2/checkout/orders', { method: 'POST', body, seller: sellerMerchantId, requestId: `create-${input.orderId}` })) as { id?: unknown } | null
  return typeof out?.id === 'string' && /^[A-Z0-9]{8,40}$/.test(out.id) ? out.id : null
}

interface PayPalCapture {
  status: string
  captureId: string | null
  orderId: string | null
  amountCents: number | null
  currency: string | null
}

function parseCapture(raw: unknown): PayPalCapture | null {
  const o = raw as { status?: unknown; purchase_units?: { custom_id?: unknown; payments?: { captures?: { id?: unknown; status?: unknown; amount?: { value?: unknown; currency_code?: unknown } }[] } }[] } | null
  if (!o || typeof o.status !== 'string') return null
  const unit = o.purchase_units?.[0]
  const cap = unit?.payments?.captures?.[0]
  const value = typeof cap?.amount?.value === 'string' ? Math.round(Number(cap.amount.value) * 100) : null
  return {
    status: typeof cap?.status === 'string' ? cap.status : o.status,
    captureId: typeof cap?.id === 'string' ? cap.id : null,
    orderId: typeof unit?.custom_id === 'string' ? unit.custom_id : null,
    amountCents: Number.isFinite(value) ? value : null,
    currency: typeof cap?.amount?.currency_code === 'string' ? cap.amount.currency_code.toLowerCase() : null,
  }
}

/**
 * Capture an approved PayPal order on the seller's account. Idempotent on PayPal's side (PayPal-Request-Id).
 * 'declined' = PayPal refused it (4xx): nothing was taken. 'unknown' = no answer: the money may have moved,
 * so the caller never retries blindly; the webhook settles a capture that did go through.
 */
export async function capturePayPalOrder(
  sellerMerchantId: string,
  paypalOrderId: string,
): Promise<{ kind: 'captured'; capture: PayPalCapture } | { kind: 'declined' } | { kind: 'unknown' }> {
  if (!/^[A-Z0-9]{8,40}$/.test(paypalOrderId)) return { kind: 'declined' }
  const out = await request(`/v2/checkout/orders/${paypalOrderId}/capture`, { method: 'POST', body: {}, seller: sellerMerchantId, requestId: `capture-${paypalOrderId}` })
  if (!out) return { kind: 'unknown' }
  if (out.status >= 400) return { kind: 'declined' }
  const capture = parseCapture(out.json)
  return capture ? { kind: 'captured', capture } : { kind: 'unknown' }
}

/** A PAYMENT.CAPTURE.COMPLETED event's capture: our order id, PayPal's order id, the amount. Null otherwise. */
export function readCaptureEvent(event: unknown): { orderId: string; paypalOrderId: string; amountCents: number; currency: string } | null {
  const e = event as { event_type?: unknown; resource?: { status?: unknown; custom_id?: unknown; amount?: { value?: unknown; currency_code?: unknown }; supplementary_data?: { related_ids?: { order_id?: unknown } } } } | null
  if (e?.event_type !== 'PAYMENT.CAPTURE.COMPLETED' || e.resource?.status !== 'COMPLETED') return null
  const r = e.resource
  const cents = typeof r.amount?.value === 'string' ? Math.round(Number(r.amount.value) * 100) : NaN
  const paypalOrderId = r.supplementary_data?.related_ids?.order_id
  if (typeof r.custom_id !== 'string' || typeof paypalOrderId !== 'string' || !Number.isFinite(cents) || typeof r.amount?.currency_code !== 'string') return null
  return { orderId: r.custom_id, paypalOrderId, amountCents: cents, currency: r.amount.currency_code.toLowerCase() }
}

/** PayPal verifies its own webhook signature; we pass the headers through and trust only SUCCESS. */
export async function verifyPayPalSignature(headers: Headers, event: unknown): Promise<boolean> {
  const webhookId = envStringOrNull('PAYPAL_WEBHOOK_ID')
  if (!webhookId) return false
  const h = (k: string) => headers.get(k) ?? ''
  const body = {
    auth_algo: h('paypal-auth-algo'),
    cert_url: h('paypal-cert-url'),
    transmission_id: h('paypal-transmission-id'),
    transmission_sig: h('paypal-transmission-sig'),
    transmission_time: h('paypal-transmission-time'),
    webhook_id: webhookId,
    webhook_event: event,
  }
  if (!body.transmission_id || !body.transmission_sig) return false
  const out = (await call('/v1/notifications/verify-webhook-signature', { method: 'POST', body })) as { verification_status?: unknown } | null
  return out?.verification_status === 'SUCCESS'
}

/**
 * Give a captured PayPal order back in full (LIVE-4986), on the seller's account. The capture id is read
 * from PayPal's own order. 'declined' = PayPal refused (nothing moved); 'unknown' = no answer.
 */
export async function refundPayPalOrder(sellerMerchantId: string, paypalOrderId: string, orderId: string): Promise<'refunded' | 'declined' | 'unknown'> {
  if (!/^[A-Z0-9]{8,40}$/.test(paypalOrderId)) return 'declined'
  const order = await request(`/v2/checkout/orders/${paypalOrderId}`, { method: 'GET', seller: sellerMerchantId })
  if (!order) return 'unknown'
  const captureId = (order.json as { purchase_units?: { payments?: { captures?: { id?: unknown; status?: unknown }[] } }[] } | null)
    ?.purchase_units?.[0]?.payments?.captures?.find((c) => c.status === 'COMPLETED' || c.status === 'PARTIALLY_REFUNDED')?.id
  if (typeof captureId !== 'string' || !/^[A-Z0-9]{8,40}$/.test(captureId)) return order.status >= 400 ? 'declined' : 'unknown'
  const out = await request(`/v2/payments/captures/${captureId}/refund`, { method: 'POST', body: {}, seller: sellerMerchantId, requestId: `refund-${orderId}` })
  if (!out) return 'unknown'
  if (out.status >= 400) return 'declined'
  const status = (out.json as { status?: unknown } | null)?.status
  return status === 'COMPLETED' || status === 'PENDING' ? 'refunded' : 'unknown'
}

/**
 * Has this PayPal order been given back (LIVE-4994)? Read from PayPal's own order on the seller's account.
 * 'refunded' = the capture was given back in full; 'not_refunded' = captured, no refund; 'unknown' =
 * no clear answer, or a refund that is pending or partial (this match records only full refunds).
 */
export async function paypalRefundState(sellerMerchantId: string, paypalOrderId: string): Promise<'refunded' | 'not_refunded' | 'unknown'> {
  if (!/^[A-Z0-9]{8,40}$/.test(paypalOrderId)) return 'unknown'
  const order = await request(`/v2/checkout/orders/${paypalOrderId}`, { method: 'GET', seller: sellerMerchantId })
  if (!order || order.status >= 300) return 'unknown'
  const payments = (order.json as { purchase_units?: { payments?: { captures?: { status?: unknown }[]; refunds?: { status?: unknown }[] } }[] } | null)
    ?.purchase_units?.[0]?.payments
  const refunds = payments?.refunds ?? []
  const captures = payments?.captures ?? []
  // REFUNDED is PayPal's own word for a capture given back in full. A pending or partial refund is not.
  if (captures.length && captures.every((c) => c.status === 'REFUNDED')) return 'refunded'
  if (refunds.length || captures.some((c) => c.status === 'PARTIALLY_REFUNDED' || c.status === 'REFUNDED')) return 'unknown'
  return captures.some((c) => c.status === 'COMPLETED') ? 'not_refunded' : 'unknown'
}
