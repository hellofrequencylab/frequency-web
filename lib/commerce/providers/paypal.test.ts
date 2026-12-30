import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const ENV = {
  PAYPAL_PAYMENTS_ENABLED: '1',
  PAYPAL_CLIENT_ID: 'client-id',
  PAYPAL_CLIENT_SECRET: 'client-secret',
  PAYPAL_PARTNER_MERCHANT_ID: 'PARTNER123',
  PAYPAL_BN_CODE: 'FREQ_BN',
}

function stubPayPal(answer: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      if (url.endsWith('/v1/oauth2/token')) return new Response(JSON.stringify({ access_token: 'tok' }))
      return answer(url, init)
    }),
  )
  return calls
}

describe('PayPal seller onboarding (LIVE-4991)', () => {
  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('is ready only with the switch on and all four partner credentials', async () => {
    const { paypalReady } = await import('./paypal')
    expect(paypalReady()).toBe(true)
    vi.stubEnv('PAYPAL_BN_CODE', '')
    expect(paypalReady()).toBe(false)
    vi.stubEnv('PAYPAL_BN_CODE', 'FREQ_BN')
    vi.stubEnv('PAYPAL_PAYMENTS_ENABLED', '')
    expect(paypalReady()).toBe(false)
  })

  it('asks for a PPCP referral tracked by the Space id and returns the action_url', async () => {
    const calls = stubPayPal(() => new Response(JSON.stringify({ links: [{ rel: 'self', href: 'https://x' }, { rel: 'action_url', href: 'https://www.sandbox.paypal.com/bizsignup/abc' }] })))
    const { createSellerReferral } = await import('./paypal')
    expect(await createSellerReferral('space-1', 'https://frequency.test/back')).toBe('https://www.sandbox.paypal.com/bizsignup/abc')
    const referral = calls.find((c) => c.url.endsWith('/v2/customer/partner-referrals'))!
    expect(referral.url.startsWith('https://api-m.sandbox.paypal.com')).toBe(true)
    const body = JSON.parse(String(referral.init.body))
    expect(body.tracking_id).toBe('space-1')
    expect(body.products).toEqual(['PPCP'])
    expect(body.partner_config_override.return_url).toBe('https://frequency.test/back')
    expect((referral.init.headers as Record<string, string>)['PayPal-Partner-Attribution-Id']).toBe('FREQ_BN')
  })

  it('reads a seller as ready only when PayPal says payments_receivable and a confirmed email', async () => {
    let record: Record<string, unknown> = { merchant_id: 'SELLER1234', tracking_id: 'space-1', payments_receivable: true, primary_email_confirmed: true }
    const calls = stubPayPal(() => new Response(JSON.stringify(record)))
    const { readSellerStatus } = await import('./paypal')
    expect(await readSellerStatus('SELLER1234')).toMatchObject({ merchantId: 'SELLER1234', trackingId: 'space-1', ready: true })
    expect(calls.some((c) => c.url.includes('/v1/customer/partners/PARTNER123/merchant-integrations/SELLER1234'))).toBe(true)
    record = { ...record, primary_email_confirmed: false }
    expect((await readSellerStatus('SELLER1234'))?.ready).toBe(false)
    record = { ...record, merchant_id: 'SOMEONEELSE' }
    expect(await readSellerStatus('SELLER1234')).toBeNull()
    expect(await readSellerStatus('../../evil')).toBeNull()
  })

  it('fails safe when PayPal is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down') }))
    const { createSellerReferral, readSellerStatus } = await import('./paypal')
    expect(await createSellerReferral('space-1', 'https://frequency.test/back')).toBeNull()
    expect(await readSellerStatus('SELLER1234')).toBeNull()
  })
})
