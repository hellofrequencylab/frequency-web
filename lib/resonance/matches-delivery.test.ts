import { beforeEach, describe, expect, it, vi } from 'vitest'
import { bothPartiesOptedIn } from './matches'

const a = '00000000-0000-4000-8000-000000000001'
const b = '00000000-0000-4000-8000-000000000002'
const fake = vi.hoisted(() => ({
  pair: { a_optin: true, b_optin: true, accepted_at: '2026-11-01' },
  consent: new Map<string, boolean>(),
  outage: false,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      let profile = ''
      return {
        select() { return this },
        eq(field: string, id: string) { if (field === 'profile_id') profile = id; return this },
        maybeSingle() {
          if (table === 'resonance_matches') return { data: fake.pair }
          if (fake.outage) throw new Error('offline')
          return { data: fake.consent.has(profile) ? { opted_in: fake.consent.get(profile) } : null }
        },
      }
    },
  }),
}))

describe('intro approval at delivery', () => {
  beforeEach(() => {
    fake.pair.b_optin = true
    fake.outage = false
    fake.consent.set(a, true).set(b, true)
  })
  it('requires both a confirmed pair and two current matching permissions', async () => {
    expect(await bothPartiesOptedIn(a, b)).toBe(true)
    fake.pair.b_optin = false
    expect(await bothPartiesOptedIn(a, b)).toBe(false)
  })
  it.each([a, b])('rejects a withdrawal after the original approval by %s', async id => {
    fake.consent.set(id, false)
    expect(await bothPartiesOptedIn(b, a)).toBe(false)
  })
  it('fails closed on missing consent or a read failure', async () => {
    fake.consent.delete(a)
    expect(await bothPartiesOptedIn(a, b)).toBe(false)
    fake.consent.set(a, true)
    fake.outage = true
    expect(await bothPartiesOptedIn(a, b)).toBe(false)
  })
})
