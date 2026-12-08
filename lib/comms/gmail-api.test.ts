// EMAIL-115: the keyless route. With GCP_WORKLOAD_IDENTITY_PROVIDER set, the sender trades the request's
// Vercel OIDC token at Google STS, has IAM Credentials sign the delegation JWT as the service account, then
// trades that for an inbox token. No key is read.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const PROVIDER = '//iam.googleapis.com/projects/671594519562/locations/global/workloadIdentityPools/vercel/providers/vercel'
const SA = 'outreach-sender@hardy-tine-517118-e4.iam.gserviceaccount.com'
const CTX = Symbol.for('@vercel/request-context')

type Call = { url: string; body: string; auth: string | null }

describe('gmail-api keyless sign-in', () => {
  let calls: Call[]
  beforeEach(() => {
    vi.resetModules()
    calls = []
    vi.stubEnv('GMAIL_SA_CLIENT_EMAIL', SA)
    vi.stubEnv('GCP_WORKLOAD_IDENTITY_PROVIDER', PROVIDER)
    vi.stubEnv('GMAIL_SA_PRIVATE_KEY', '')
    ;(globalThis as Record<symbol, unknown>)[CTX] = { get: () => ({ headers: { 'x-vercel-oidc-token': 'vercel-oidc' } }) }
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const headers = (init.headers ?? {}) as Record<string, string>
      calls.push({ url, body: String(init.body ?? ''), auth: headers.Authorization ?? null })
      const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 })
      if (url.startsWith('https://sts.googleapis.com')) return json({ access_token: 'federated', expires_in: 3600 })
      if (url.includes(':signJwt')) return json({ signedJwt: 'signed.by.google' })
      if (url.startsWith('https://oauth2.googleapis.com')) return json({ access_token: 'inbox', expires_in: 3600 })
      return json({ historyId: '42' })
    })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    delete (globalThis as Record<symbol, unknown>)[CTX]
  })

  it('is configured with no key and reads an inbox through STS, signJwt and the token endpoint', async () => {
    const api = await import('@/lib/comms/gmail-api')
    expect(api.gmailConfigured()).toBe(true)
    expect(await api.getGmailHistoryId('daniel@frequencylocals.com')).toBe('42')
    const [sts, sign, token, gmail] = calls
    expect(sts.url).toBe('https://sts.googleapis.com/v1/token')
    const stsBody = new URLSearchParams(sts.body)
    expect(stsBody.get('subject_token')).toBe('vercel-oidc')
    expect(stsBody.get('audience')).toBe(PROVIDER)
    expect(sign.url).toBe(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(SA)}:signJwt`)
    expect(sign.auth).toBe('Bearer federated')
    const claims = JSON.parse(JSON.parse(sign.body).payload)
    expect(claims).toMatchObject({ iss: SA, sub: 'daniel@frequencylocals.com', aud: 'https://oauth2.googleapis.com/token' })
    expect(claims.scope).toContain('gmail.send')
    expect(new URLSearchParams(token.body).get('assertion')).toBe('signed.by.google')
    expect(gmail.auth).toBe('Bearer inbox')
  })

  it('is not configured without the service account email', async () => {
    vi.stubEnv('GMAIL_SA_CLIENT_EMAIL', '')
    const api = await import('@/lib/comms/gmail-api')
    expect(api.gmailConfigured()).toBe(false)
  })

  it('sends nothing to Google when there is no OIDC token', async () => {
    delete (globalThis as Record<symbol, unknown>)[CTX]
    vi.stubEnv('VERCEL_OIDC_TOKEN', '')
    const api = await import('@/lib/comms/gmail-api')
    expect(await api.getGmailHistoryId('daniel@frequencylocals.com')).toBeNull()
    expect(calls).toHaveLength(0)
  })
})
