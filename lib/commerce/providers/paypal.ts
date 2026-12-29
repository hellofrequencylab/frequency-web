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
// Checkout (orders, capture, the webhook check) lands with LIVE-4992.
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

async function call(path: string, init: { method: 'GET' | 'POST'; body?: unknown; seller?: string; requestId?: string }): Promise<unknown | null> {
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
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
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

export interface SellerStatus {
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
