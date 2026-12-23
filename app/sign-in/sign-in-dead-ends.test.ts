import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4811: the sign-in dead ends. Each case below left an existing member somewhere they could not finish.
const m = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  updateError: null as null | { code?: string; message?: string },
}))
vi.mock('next/navigation', () => ({ redirect: (to: string) => { throw new Error(`to:${to}`) } }))
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ origin: 'https://example.test' }),
  cookies: async () => ({
    get: (k: string) => (m.jar.has(k) ? { name: k, value: m.jar.get(k)! } : undefined),
    set: (k: string, v: string) => void m.jar.set(k, v),
    delete: (k: string | { name: string }) => void m.jar.delete(typeof k === 'string' ? k : k.name),
  }),
}))
vi.mock('@/lib/rate-limit', () => ({ rateLimitOk: async () => true }))
vi.mock('@/lib/auth/bot-check', () => ({ botCheckToken: () => undefined, botCheckMissing: () => false }))
vi.mock('@/lib/analytics/ga-client-id', () => ({ withSignupGa: async (o: object) => o }))
vi.mock('@/lib/auth/finish-sign-in', () => ({ finishSignIn: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u', email: 'a@example.test', last_sign_in_at: new Date().toISOString() } } }),
      updateUser: async () => ({ error: m.updateError }),
      signOut: async () => ({ error: null }),
      signInWithOtp: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({ error: null }),
    },
  }),
}))

const { requestPasswordReset, setNewPassword, signInWithMagicLink } = await import('./actions')
const form = (o: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(o)) f.set(k, v)
  return f
}
const NEW_PASSWORD = { password: 'a long enough phrase 42' }

beforeEach(() => {
  m.jar.clear()
  m.updateError = null
})

describe('a saved destination belongs to the sign-in that asked for it', () => {
  it('an ordinary sign-in after "Forgot password" does not land on the new-password form', async () => {
    await expect(requestPasswordReset(form({ email: 'a@example.test' }))).rejects.toThrow('sent=reset')
    expect(m.jar.get('fq_post_login')).toBe('/sign-in?step=new-password')
    await expect(signInWithMagicLink(form({ email: 'a@example.test', mode: 'signin' }))).rejects.toThrow('to:/sign-in/confirm')
    expect(m.jar.has('fq_post_login')).toBe(false)
  })

  it('still carries the page somebody did ask for', async () => {
    await expect(signInWithMagicLink(form({ email: 'a@example.test', next: '/events/x?tab=guests' }))).rejects.toThrow('confirm')
    expect(m.jar.get('fq_post_login')).toBe('/events/x?tab=guests')
  })
})

describe('setting a new password', () => {
  it('asks for the authenticator code first when the account has one, then comes back', async () => {
    m.updateError = { code: 'insufficient_aal' }
    await expect(setNewPassword(form(NEW_PASSWORD))).rejects.toThrow(
      `to:/sign-in?step=mfa&next=${encodeURIComponent('/sign-in?step=new-password')}`,
    )
  })

  it('never blames the email address when the save itself failed', async () => {
    m.updateError = { code: 'unexpected_failure', message: 'x' }
    await expect(setNewPassword(form(NEW_PASSWORD))).rejects.toThrow('error=save')
  })
})
